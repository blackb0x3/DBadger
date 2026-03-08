import { invoke } from "@tauri-apps/api/core";
import {
  startTransition,
  useCallback,
  useEffect,
  useEffectEvent,
  useState,
} from "react";

import { ConnectionManager } from "./components/ConnectionManager";
import { QueryTabs } from "./components/QueryTabs";
import { ResultsPanel } from "./components/ResultsPanel";
import { SchemaBrowser } from "./components/SchemaBrowser";
import { SettingsPanel } from "./components/SettingsPanel";
import { SplitPane } from "./components/SplitPane";
import { ToastViewport } from "./components/ToastViewport";
import { loadConnections, saveConnections } from "./lib/connections";
import { makeQueryTab } from "./lib/query";
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  saveAppSettings,
} from "./lib/settings";
import type {
  AppSettings,
  AppToast,
  ConnectionConfig,
  ConnectionTestResult,
  QueryExecutionResult,
  QueryTab,
  SchemaNode,
} from "./types";

interface TabSwitchSession {
  modifierKey: "Control" | "Meta";
  candidateTabIds: string[];
  selectedIndex: number;
}

function App() {
  const [connections, setConnections] = useState<ConnectionConfig[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [isConnectionManagerOpen, setIsConnectionManagerOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeConnectionId, setActiveConnectionId] = useState<string>();
  const [tabs, setTabs] = useState<QueryTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [toasts, setToasts] = useState<AppToast[]>([]);
  const [tabHistory, setTabHistory] = useState<string[]>([]);
  const [tabSwitchSession, setTabSwitchSession] = useState<TabSwitchSession | null>(null);
  const [resultsByTab, setResultsByTab] = useState<
    Record<string, QueryExecutionResult | undefined>
  >({});
  const [errorsByTab, setErrorsByTab] = useState<Record<string, string | undefined>>({});
  const [runningTabId, setRunningTabId] = useState<string>();

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];

  const pushToast = useCallback((toast: Omit<AppToast, "id">) => {
    setToasts((current) => [
      {
        id: crypto.randomUUID(),
        ...toast,
      },
      ...current,
    ].slice(0, 5));
  }, []);

  const dismissToast = useCallback((toastId: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }, []);

  useEffect(() => {
    void (async () => {
      const [connectionsResult, settingsResult] = await Promise.allSettled([
        loadConnections(),
        loadAppSettings(),
      ]);

      if (connectionsResult.status === "fulfilled") {
        setConnections(connectionsResult.value);
        setActiveConnectionId(connectionsResult.value[0]?.id);
      } else {
        pushToast({
          tone: "error",
          title: "Could not load connections",
          message:
            connectionsResult.reason instanceof Error
              ? connectionsResult.reason.message
              : "Unable to read saved connections.",
        });
      }

      if (settingsResult.status === "fulfilled") {
        setSettings(settingsResult.value);
      } else {
        pushToast({
          tone: "error",
          title: "Could not load settings",
          message:
            settingsResult.reason instanceof Error
              ? settingsResult.reason.message
              : "Unable to read saved settings.",
        });
      }

      setLoadingConnections(false);
    })();
  }, [pushToast]);

  useEffect(() => {
    setTabs((currentTabs) => {
      if (currentTabs.length > 0) {
        return currentTabs.map((tab) =>
          tab.connectionId && !connections.some((connection) => connection.id === tab.connectionId)
            ? { ...tab, connectionId: undefined }
            : tab,
        );
      }

      const connection = connections.find((entry) => entry.id === activeConnectionId);
      const nextTab = makeQueryTab(0, connection);
      setActiveTabId(nextTab.id);
      setTabHistory([nextTab.id]);
      return [nextTab];
    });

    if (activeConnectionId && !connections.some((connection) => connection.id === activeConnectionId)) {
      setActiveConnectionId(connections[0]?.id);
    }
  }, [activeConnectionId, connections]);

  useEffect(() => {
    if (!activeTabId && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [activeTabId, tabs]);

  useEffect(() => {
    const availableTabIds = new Set(tabs.map((tab) => tab.id));
    setTabHistory((current) => current.filter((tabId) => availableTabIds.has(tabId)));
  }, [tabs]);

  useEffect(() => {
    if (!activeTabId || !tabs.some((tab) => tab.id === activeTabId)) {
      return;
    }

    if (tabSwitchSession) {
      return;
    }

    setTabHistory((current) => recordTabVisit(current, activeTabId));
  }, [activeTabId, tabSwitchSession, tabs]);

  useEffect(() => {
    if (!tabSwitchSession) {
      return;
    }

    const availableTabIds = new Set(tabs.map((tab) => tab.id));
    const candidateTabIds = tabSwitchSession.candidateTabIds.filter((tabId) =>
      availableTabIds.has(tabId),
    );

    if (candidateTabIds.length === 0) {
      setTabSwitchSession(null);
      return;
    }

    const selectedIndex = Math.min(
      tabSwitchSession.selectedIndex,
      candidateTabIds.length - 1,
    );

    if (
      candidateTabIds.length !== tabSwitchSession.candidateTabIds.length ||
      selectedIndex !== tabSwitchSession.selectedIndex
    ) {
      setTabSwitchSession({
        ...tabSwitchSession,
        candidateTabIds,
        selectedIndex,
      });
    }
  }, [tabSwitchSession, tabs]);

  const handleTabShortcut = useEffectEvent(
    (
      direction: "forward" | "backward" = "forward",
      modifierKey?: "Control" | "Meta",
    ) => {
      if (isConnectionManagerOpen || isSettingsOpen) {
        return;
      }

      if (settings.tabSwitchingMode === "lastViewed" && modifierKey) {
        const candidateTabIds =
          tabSwitchSession?.modifierKey === modifierKey
            ? tabSwitchSession.candidateTabIds
            : getLastViewedCycleTabIds(tabs, activeTabId, tabHistory);

        if (candidateTabIds.length === 0) {
          return;
        }

        const step = direction === "backward" ? -1 : 1;
        const startingIndex = direction === "backward" ? 0 : -1;
        const previousIndex =
          tabSwitchSession?.modifierKey === modifierKey
            ? tabSwitchSession.selectedIndex
            : startingIndex;
        const selectedIndex = modulo(previousIndex + step, candidateTabIds.length);
        const nextTabId = candidateTabIds[selectedIndex];

        setTabSwitchSession({
          modifierKey,
          candidateTabIds,
          selectedIndex,
        });
        setActiveTabId(nextTabId);
        return;
      }

      const nextTabId = resolveNextTabId(
        tabs,
        activeTabId,
        settings.tabSwitchingMode,
        tabHistory,
        direction,
      );

      if (nextTabId && nextTabId !== activeTabId) {
        setActiveTabId(nextTabId);
      }
    },
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Tab" || !(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }

      if (isConnectionManagerOpen || isSettingsOpen || tabs.length < 2) {
        return;
      }

      event.preventDefault();
      handleTabShortcut(
        event.shiftKey ? "backward" : "forward",
        event.metaKey ? "Meta" : "Control",
      );
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (event.key === tabSwitchSession?.modifierKey) {
        setTabSwitchSession(null);
      }
    }

    function handleWindowBlur() {
      setTabSwitchSession(null);
    }

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [
    handleTabShortcut,
    isConnectionManagerOpen,
    isSettingsOpen,
    tabSwitchSession?.modifierKey,
    tabs.length,
  ]);

  async function persistConnections(nextConnections: ConnectionConfig[]) {
    try {
      await saveConnections(nextConnections);
      setConnections(nextConnections);
    } catch (error) {
      throw error;
    }
  }

  async function persistSettings(nextSettings: AppSettings) {
    setSavingSettings(true);

    try {
      await saveAppSettings(nextSettings);
      setSettings(nextSettings);
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not save settings",
        message:
          error instanceof Error ? error.message : "Unable to save settings.",
      });
      throw error;
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveConnection(connection: ConnectionConfig) {
    const nextConnections = upsertConnection(connections, connection);
    await persistConnections(nextConnections);
    if (!activeConnectionId) {
      setActiveConnectionId(connection.id);
    }
  }

  async function handleDeleteConnection(connectionId: string) {
    const nextConnections = connections.filter((connection) => connection.id !== connectionId);
    await persistConnections(nextConnections);
    if (activeConnectionId === connectionId) {
      setActiveConnectionId(nextConnections[0]?.id);
    }
  }

  async function handleTestConnection(
    connection: ConnectionConfig,
  ): Promise<ConnectionTestResult> {
    return invoke<ConnectionTestResult>("test_connection", { connection });
  }

  async function handleLoadSchema(
    connection: ConnectionConfig,
    node?: SchemaNode,
  ): Promise<SchemaNode[]> {
    return invoke<SchemaNode[]>("fetch_schema", { connection, node });
  }

  function addTab() {
    const connection = connections.find((entry) => entry.id === activeConnectionId);
    const nextTab = makeQueryTab(tabs.length, connection);
    setTabs((current) => [...current, nextTab]);
    setActiveTabId(nextTab.id);
  }

  function closeTab(tabId: string) {
    const remainingTabs = tabs.filter((tab) => tab.id !== tabId);
    const remainingHistory = tabHistory.filter((historyTabId) => historyTabId !== tabId);

    if (remainingTabs.length === 0) {
      const replacementTab = makeQueryTab(0);
      setTabs([replacementTab]);
      setActiveTabId(replacementTab.id);
      setTabHistory([replacementTab.id]);
    } else {
      setTabs(remainingTabs);
      setTabHistory(remainingHistory);

      if (activeTabId === tabId) {
        setActiveTabId(
          remainingHistory.find((historyTabId) =>
            remainingTabs.some((tab) => tab.id === historyTabId),
          ) ?? remainingTabs[remainingTabs.length - 1]?.id,
        );
      }
    }

    setResultsByTab((current) => {
      const next = { ...current };
      delete next[tabId];
      return next;
    });
    setErrorsByTab((current) => {
      const next = { ...current };
      delete next[tabId];
      return next;
    });
  }

  function updateTab(tabId: string, patch: Partial<QueryTab>) {
    setTabs((current) =>
      current.map((tab) => (tab.id === tabId ? { ...tab, ...patch } : tab)),
    );
  }

  function handleUpdateSettings(patch: Partial<AppSettings>) {
    void (async () => {
      try {
        await persistSettings({
          ...settings,
          ...patch,
        });
      } catch {
        return;
      }
    })();
  }

  function handleResetSettings() {
    void (async () => {
      try {
        await persistSettings(DEFAULT_APP_SETTINGS);
        pushToast({
          tone: "success",
          title: "Settings reset",
          message: "Workspace preferences returned to their default values.",
        });
      } catch {
        return;
      }
    })();
  }

  async function runQuery(query: string) {
    if (!activeTab) {
      return;
    }

    const connection = connections.find(
      (entry) => entry.id === (activeTab.connectionId ?? activeConnectionId),
    );

    if (!connection) {
      setErrorsByTab((current) => ({
        ...current,
        [activeTab.id]: "Select a connection before running a query.",
      }));
      return;
    }

    if (query.trim().length === 0) {
      setErrorsByTab((current) => ({
        ...current,
        [activeTab.id]: "Enter a query or select non-empty text before running.",
      }));
      return;
    }

    setRunningTabId(activeTab.id);
    setErrorsByTab((current) => ({
      ...current,
      [activeTab.id]: undefined,
    }));

    try {
      const result = await invoke<QueryExecutionResult>("execute_query", {
        connection,
        query,
      });

      startTransition(() => {
        setResultsByTab((current) => ({
          ...current,
          [activeTab.id]: result,
        }));
      });
    } catch (error) {
      setErrorsByTab((current) => ({
        ...current,
        [activeTab.id]: error instanceof Error ? error.message : String(error),
      }));
    } finally {
      setRunningTabId(undefined);
    }
  }

  return (
    <>
      <div className="relative h-full overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(242,179,111,0.09),transparent_22%),radial-gradient(circle_at_bottom_right,rgba(97,192,255,0.14),transparent_20%),#07101a]">
        <div className="flex h-full flex-col">
          <header className="border-b border-slate-900 bg-slate-950/80 px-6 py-5 backdrop-blur">
            <div className="flex items-center justify-between gap-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-300/70">
                  DBadger
                </p>
                <h1 className="font-display text-3xl text-slate-50">
                  Desktop query workbench
                </h1>
                <p className="mt-2 max-w-2xl text-sm text-slate-400">
                  A DataGrip-inspired foundation with typed local connections, a lazy structure tree, Monaco-based editors, and Tauri-backed execution for SQL and graph/document databases.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="db-button-secondary"
                  onClick={() => setIsConnectionManagerOpen(true)}
                >
                  Connections
                </button>
                <button
                  type="button"
                  className="db-button-secondary"
                  onClick={() => setIsSettingsOpen(true)}
                >
                  Settings
                </button>
                <button type="button" className="db-button-primary" onClick={addTab}>
                  New tab
                </button>
              </div>
            </div>
          </header>

          <div className="min-h-0 flex-1 p-4">
            {loadingConnections ? (
              <div className="flex h-full items-center justify-center rounded-[32px] border border-slate-900 bg-slate-950/60">
                <p className="text-sm text-slate-500">Loading connections…</p>
              </div>
            ) : (
              <div className="h-full overflow-hidden rounded-[32px] border border-slate-900 bg-slate-950/50 shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
                <SplitPane direction="horizontal" defaultRatio={0.28} minPrimary={260} minSecondary={520}>
                  <SchemaBrowser
                    connections={connections}
                    activeConnectionId={activeConnectionId}
                    onActiveConnectionChange={setActiveConnectionId}
                    onManageConnections={() => setIsConnectionManagerOpen(true)}
                    loadChildren={handleLoadSchema}
                  />
                  <SplitPane direction="vertical" defaultRatio={0.56} minPrimary={300} minSecondary={220}>
                    <QueryTabs
                      tabs={tabs}
                      activeTabId={activeTabId}
                      connections={connections}
                      onSelectTab={setActiveTabId}
                      onAddTab={addTab}
                      onCloseTab={closeTab}
                      onUpdateTab={updateTab}
                      onRun={runQuery}
                      running={runningTabId === activeTab?.id}
                      editorWordWrap={settings.editorWordWrap}
                    />
                    <ResultsPanel
                      result={activeTab ? resultsByTab[activeTab.id] : undefined}
                      error={activeTab ? errorsByTab[activeTab.id] : undefined}
                      running={runningTabId === activeTab?.id}
                    />
                  </SplitPane>
                </SplitPane>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConnectionManager
        open={isConnectionManagerOpen}
        connections={connections}
        onClose={() => setIsConnectionManagerOpen(false)}
        onSave={handleSaveConnection}
        onDelete={handleDeleteConnection}
        onTest={handleTestConnection}
        onNotify={pushToast}
      />
      <SettingsPanel
        open={isSettingsOpen}
        settings={settings}
        saving={savingSettings}
        onClose={() => setIsSettingsOpen(false)}
        onUpdate={handleUpdateSettings}
        onReset={handleResetSettings}
      />
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

function upsertConnection(
  connections: ConnectionConfig[],
  connection: ConnectionConfig,
) {
  const existingIndex = connections.findIndex((entry) => entry.id === connection.id);

  if (existingIndex === -1) {
    return [...connections, connection];
  }

  return connections.map((entry) => (entry.id === connection.id ? connection : entry));
}

function recordTabVisit(history: string[], tabId: string) {
  return [tabId, ...history.filter((entry) => entry !== tabId)];
}

function getLastViewedCycleTabIds(
  tabs: QueryTab[],
  activeTabId: string | undefined,
  tabHistory: string[],
) {
  const currentTabId = activeTabId ?? tabs[0]?.id;

  if (!currentTabId) {
    return [];
  }

  const availableTabIds = new Set(tabs.map((tab) => tab.id));
  const previousTabIds = tabHistory.filter(
    (tabId) => tabId !== currentTabId && availableTabIds.has(tabId),
  );

  return [...previousTabIds, currentTabId];
}

function resolveNextTabId(
  tabs: QueryTab[],
  activeTabId: string | undefined,
  switchingMode: AppSettings["tabSwitchingMode"],
  tabHistory: string[],
  direction: "forward" | "backward",
) {
  if (tabs.length < 2) {
    return undefined;
  }

  const currentTabId = activeTabId ?? tabs[0]?.id;

  if (!currentTabId) {
    return tabs[0]?.id;
  }

  if (switchingMode === "lastViewed") {
    return (
      tabHistory.find((tabId) => tabId !== currentTabId && tabs.some((tab) => tab.id === tabId)) ??
      tabs.find((tab) => tab.id !== currentTabId)?.id
    );
  }

  const currentIndex = tabs.findIndex((tab) => tab.id === currentTabId);

  if (currentIndex === -1) {
    return tabs[0]?.id;
  }

  const nextIndex =
    (currentIndex + (direction === "backward" ? -1 : 1) + tabs.length) % tabs.length;

  return tabs[nextIndex]?.id;
}

function modulo(value: number, length: number) {
  return ((value % length) + length) % length;
}

export default App;
