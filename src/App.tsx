import { invoke } from "@tauri-apps/api/core";
import { startTransition, useEffect, useState } from "react";

import { ConnectionManager } from "./components/ConnectionManager";
import { QueryTabs } from "./components/QueryTabs";
import { ResultsPanel } from "./components/ResultsPanel";
import { SchemaBrowser } from "./components/SchemaBrowser";
import { SplitPane } from "./components/SplitPane";
import { loadConnections, saveConnections } from "./lib/connections";
import { makeQueryTab } from "./lib/query";
import type {
  ConnectionConfig,
  ConnectionTestResult,
  QueryExecutionResult,
  QueryTab,
  SchemaNode,
} from "./types";

function App() {
  const [connections, setConnections] = useState<ConnectionConfig[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [storageError, setStorageError] = useState<string>();
  const [isConnectionManagerOpen, setIsConnectionManagerOpen] = useState(false);
  const [activeConnectionId, setActiveConnectionId] = useState<string>();
  const [tabs, setTabs] = useState<QueryTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>();
  const [resultsByTab, setResultsByTab] = useState<
    Record<string, QueryExecutionResult | undefined>
  >({});
  const [errorsByTab, setErrorsByTab] = useState<Record<string, string | undefined>>({});
  const [runningTabId, setRunningTabId] = useState<string>();

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];

  useEffect(() => {
    void (async () => {
      try {
        const storedConnections = await loadConnections();
        setConnections(storedConnections);
        setActiveConnectionId(storedConnections[0]?.id);
      } catch (error) {
        setStorageError(
          error instanceof Error ? error.message : "Unable to read saved connections.",
        );
      } finally {
        setLoadingConnections(false);
      }
    })();
  }, []);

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

  async function persistConnections(nextConnections: ConnectionConfig[]) {
    try {
      await saveConnections(nextConnections);
      setConnections(nextConnections);
      setStorageError(undefined);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to save connections.";
      setStorageError(message);
      throw error;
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
    setTabs((current) => {
      const remaining = current.filter((tab) => tab.id !== tabId);
      const fallback = remaining[remaining.length - 1];
      if (activeTabId === tabId) {
        setActiveTabId(fallback?.id);
      }
      return remaining.length > 0 ? remaining : [makeQueryTab(0)];
    });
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

  async function runQuery() {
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

    setRunningTabId(activeTab.id);
    setErrorsByTab((current) => ({
      ...current,
      [activeTab.id]: undefined,
    }));

    try {
      const result = await invoke<QueryExecutionResult>("execute_query", {
        connection,
        query: activeTab.query,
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
                <button type="button" className="db-button-primary" onClick={addTab}>
                  New tab
                </button>
              </div>
            </div>
            {storageError ? (
              <div className="mt-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
                {storageError}
              </div>
            ) : null}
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
      />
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

export default App;
