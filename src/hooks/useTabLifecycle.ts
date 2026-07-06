import {
  useCallback,
  useMemo,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  isFileQueryTab,
  isQueryTabDirty,
  makeScratchpadSession,
  makeQueryTab,
  restoreScratchpadTab,
} from "../lib/query";
import {
  getLastViewedCycleTabIds,
  modulo,
  recordTabVisit,
  resolveTabIdAfterClose,
  resolveNextTabId,
} from "../lib/tabs";
import { createQueryWorkspaceTab } from "../lib/queryWorkspace";
import type {
  AppSettings,
  ConnectionConfig,
  QueryResultsUiState,
  QueryTab,
  ScratchpadSession,
  QueryWorkspaceTab,
  DatabaseKind,
} from "../types";

interface TabSwitchSession {
  modifierKey: "Control" | "Meta";
  candidateTabIds: string[];
  selectedIndex: number;
}

export interface CloseTabOptions {
  nextActiveTabMode?: "history" | "sequence";
}

export interface AddQueryTabOptions {
  title?: string;
  query?: string;
  connectionId?: string | null;
  databaseKind?: DatabaseKind;
}

export function useTabLifecycle(
  connections: ConnectionConfig[],
  activeConnectionId: string | undefined,
  settings: AppSettings,
  isModalOpen: boolean,
  onRequestNewTab?: () => void,
  onRequestCloseTab?: (tabId: string, options?: CloseTabOptions) => void,
) {
  const [workspaceTabs, setWorkspaceTabs] = useState<QueryWorkspaceTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>();
  const [tabHistory, setTabHistory] = useState<string[]>([]);
  const [tabSwitchSession, setTabSwitchSession] =
    useState<TabSwitchSession | null>(null);

  const stableTabsRef = useRef<QueryTab[]>([]);
  const tabs = useMemo(() => {
    const nextTabs = workspaceTabs.map((entry) => entry.tab);
    const currentTabs = stableTabsRef.current;

    if (
      currentTabs.length === nextTabs.length &&
      currentTabs.every((tab, index) => tab === nextTabs[index])
    ) {
      return currentTabs;
    }

    stableTabsRef.current = nextTabs;
    return nextTabs;
  }, [workspaceTabs]);

  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  );

  const activeWorkspaceTab = useMemo(
    () =>
      workspaceTabs.find((entry) => entry.tab.id === activeTab?.id) ??
      workspaceTabs[0],
    [activeTab?.id, workspaceTabs],
  );

  const dirtyFileTabs = useMemo(
    () => tabs.filter((tab) => isFileQueryTab(tab) && isQueryTabDirty(tab)),
    [tabs],
  );

  // A stable primitive derived from connection identity — changes only when the
  // set of IDs changes, not on every render where the array is a new reference.
  const connectionIds = connections.map((c) => c.id).join(",");

  const setTabs = useCallback<React.Dispatch<React.SetStateAction<QueryTab[]>>>(
    (value) => {
      setWorkspaceTabs((current) => {
        const currentTabs = current.map((entry) => entry.tab);
        const nextTabs =
          typeof value === "function" ? value(currentTabs) : value;

        return reconcileWorkspaceTabs(current, nextTabs);
      });
    },
    [],
  );

  // Sync tabs with connections — clear connectionId on any tab whose connection
  // has been deleted.
  useEffect(() => {
    const validIds = new Set(connectionIds.split(",").filter(Boolean));
    setTabs((currentTabs) =>
      currentTabs.map((tab) =>
        tab.connectionId && !validIds.has(tab.connectionId)
          ? { ...tab, connectionId: undefined }
          : tab,
      ),
    );
  }, [connectionIds, setTabs]);

  // Ensure active tab exists
  useEffect(() => {
    if (!activeTabId && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [activeTabId, tabs]);

  // Clean up history when tabs change
  useEffect(() => {
    const availableTabIds = new Set(tabs.map((tab) => tab.id));
    setTabHistory((current) =>
      current.filter((tabId) => availableTabIds.has(tabId)),
    );
  }, [tabs]);

  // Record tab visits
  useEffect(() => {
    if (!activeTabId || !tabs.some((tab) => tab.id === activeTabId)) {
      return;
    }

    if (tabSwitchSession) {
      return;
    }

    setTabHistory((current) => recordTabVisit(current, activeTabId));
  }, [activeTabId, tabSwitchSession, tabs]);

  // Sync switch session with available tabs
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
      if (isModalOpen) {
        return;
      }

      if (settings.workspace.tabSwitchingMode === "lastViewed" && modifierKey) {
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
        const selectedIndex = modulo(
          previousIndex + step,
          candidateTabIds.length,
        );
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
        settings.workspace.tabSwitchingMode,
        tabHistory,
        direction,
      );

      if (nextTabId && nextTabId !== activeTabId) {
        setActiveTabId(nextTabId);
      }
    },
  );

  const handleKeyboardShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) {
      return;
    }

    if (isModalOpen) {
      return;
    }

    if (event.key === "Tab") {
      if (tabs.length < 2) {
        return;
      }

      event.preventDefault();
      handleTabShortcut(
        event.shiftKey ? "backward" : "forward",
        event.metaKey ? "Meta" : "Control",
      );
      return;
    }

    if (!event.shiftKey && event.key.toLowerCase() === "t") {
      event.preventDefault();
      onRequestNewTab?.();
      return;
    }

    if (!event.shiftKey && event.key.toLowerCase() === "w" && activeTabId) {
      event.preventDefault();
      if (onRequestCloseTab) {
        onRequestCloseTab(activeTabId, { nextActiveTabMode: "sequence" });
        return;
      }

      void closeTab(activeTabId, { nextActiveTabMode: "sequence" });
    }
  });

  const handleKeyboardShortcutRelease = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === tabSwitchSession?.modifierKey) {
      setTabSwitchSession(null);
    }
  });

  const handleKeyboardShortcutBlur = useEffectEvent(() => {
    setTabSwitchSession(null);
  });

  // Keyboard shortcut handler
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      handleKeyboardShortcut(event);
    }

    function handleKeyUp(event: KeyboardEvent) {
      handleKeyboardShortcutRelease(event);
    }

    function handleWindowBlur() {
      handleKeyboardShortcutBlur();
    }

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, []);

  const addTab = useCallback((options: AddQueryTabOptions = {}) => {
    const connection = resolveNewTabConnection({
      connections,
      activeConnectionId,
      settings,
      connectionId: options.connectionId,
      databaseKind: options.databaseKind,
    });
    const effectiveDatabaseKind = connection?.kind ?? options.databaseKind;
    const nextTab = {
      ...makeQueryTab(tabs.length, connection, effectiveDatabaseKind),
      ...(typeof options.title === "string" && options.title.trim().length > 0
        ? { title: options.title.trim() }
        : {}),
      ...(typeof options.query === "string" ? { query: options.query } : {}),
    };
    setWorkspaceTabs((current) => [...current, createQueryWorkspaceTab(nextTab)]);
    setActiveTabId(nextTab.id);
  }, [
    activeConnectionId,
    connections,
    settings,
    tabs.length,
  ]);

  const closeTab = useCallback(async (
    tabId: string,
    options?: CloseTabOptions,
  ) => {
    const nextActiveTabId =
      activeTabId === tabId && options?.nextActiveTabMode === "sequence"
        ? resolveTabIdAfterClose(tabs, tabId)
        : undefined;

    const remainingTabs = tabs.filter((tab) => tab.id !== tabId);
    const remainingHistory = tabHistory.filter(
      (historyTabId) => historyTabId !== tabId,
    );

    if (remainingTabs.length === 0) {
      setWorkspaceTabs([]);
      setActiveTabId(undefined);
      setTabHistory([]);
    } else {
      setWorkspaceTabs((current) => reconcileWorkspaceTabs(current, remainingTabs));
      setTabHistory(remainingHistory);

      if (activeTabId === tabId) {
        setActiveTabId(
          nextActiveTabId ??
            remainingHistory.find((historyTabId) =>
              remainingTabs.some((tab) => tab.id === historyTabId),
            ) ??
            remainingTabs[remainingTabs.length - 1]?.id,
        );
      }
    }

  }, [activeTabId, tabHistory, tabs]);

  const updateTab = useCallback((tabId: string, patch: Partial<QueryTab>) => {
    setTabs((current) =>
      current.map((tab) => (tab.id === tabId ? { ...tab, ...patch } : tab)),
    );
  }, [setTabs]);

  const updateTabResultsUi = useCallback((
    tabId: string,
    value: React.SetStateAction<QueryResultsUiState>,
  ) => {
    setWorkspaceTabs((current) =>
      current.map((entry) => {
        if (entry.tab.id !== tabId) {
          return entry;
        }

        const nextResultsUi =
          typeof value === "function" ? value(entry.resultsUi) : value;
        return { ...entry, resultsUi: nextResultsUi };
      }),
    );
  }, []);

  function restoreScratchpadSession(session: ScratchpadSession) {
    if (tabs.length > 0) {
      return;
    }

    const restoredTabs = session.tabs.map(restoreScratchpadTab);
    const nextActiveTabId =
      session.activeTabId &&
      restoredTabs.some((tab) => tab.id === session.activeTabId)
        ? session.activeTabId
        : restoredTabs[0]?.id;

    setWorkspaceTabs(restoredTabs.map(createQueryWorkspaceTab));
    setActiveTabId(nextActiveTabId);
    setTabHistory(nextActiveTabId ? [nextActiveTabId] : []);
  }

  function getScratchpadSession() {
    return makeScratchpadSession(tabs, activeTabId);
  }

  return {
    tabs,
    setTabs,
    workspaceTabs,
    setWorkspaceTabs,
    activeWorkspaceTab,
    activeTab,
    activeTabId,
    dirtyFileTabs,
    setActiveTabId,
    addTab,
    closeTab,
    updateTab,
    updateTabResultsUi,
    restoreScratchpadSession,
    getScratchpadSession,
  };
}

function reconcileWorkspaceTabs(
  current: QueryWorkspaceTab[],
  nextTabs: QueryTab[],
) {
  const currentById = new Map(current.map((entry) => [entry.tab.id, entry]));

  return nextTabs.map((tab) => {
    const existing = currentById.get(tab.id);

    if (!existing) {
      return createQueryWorkspaceTab(tab);
    }

    if (existing.tab === tab) {
      return existing;
    }

    return { ...existing, tab };
  });
}

function resolveNewTabConnection({
  connections,
  activeConnectionId,
  settings,
  connectionId,
  databaseKind,
}: {
  connections: ConnectionConfig[];
  activeConnectionId: string | undefined;
  settings: AppSettings;
  connectionId?: string | null;
  databaseKind?: DatabaseKind;
}) {
  if (connectionId !== undefined) {
    return connectionId === null
      ? undefined
      : connections.find((entry) => entry.id === connectionId);
  }

  if (databaseKind) {
    return connections.find((entry) => entry.kind === databaseKind);
  }

  if (settings.workspace.defaultNewTabConnectionMode !== "active") {
    return undefined;
  }

  return connections.find((entry) => entry.id === activeConnectionId);
}
