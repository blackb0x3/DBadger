import {
  useCallback,
  useMemo,
  useEffect,
  useEffectEvent,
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
import type {
  AppSettings,
  ConnectionConfig,
  QueryResultState,
  QueryTab,
  ScratchpadSession,
} from "../types";

interface TabSwitchSession {
  modifierKey: "Control" | "Meta";
  candidateTabIds: string[];
  selectedIndex: number;
}

export interface CloseTabOptions {
  nextActiveTabMode?: "history" | "sequence";
}

export function useTabLifecycle(
  connections: ConnectionConfig[],
  activeConnectionId: string | undefined,
  settings: AppSettings,
  isModalOpen: boolean,
) {
  const [tabs, setTabs] = useState<QueryTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>();
  const [tabHistory, setTabHistory] = useState<string[]>([]);
  const [tabSwitchSession, setTabSwitchSession] =
    useState<TabSwitchSession | null>(null);
  const [resultsByTab, setResultsByTab] = useState<
    Record<string, QueryResultState | undefined>
  >({});
  const [errorsByTab, setErrorsByTab] = useState<
    Record<string, string | undefined>
  >({});
  const [runningTabIds, setRunningTabIds] = useState<Set<string>>(new Set());

  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  );

  const dirtyFileTabs = useMemo(
    () => tabs.filter((tab) => isFileQueryTab(tab) && isQueryTabDirty(tab)),
    [tabs],
  );

  // A stable primitive derived from connection identity — changes only when the
  // set of IDs changes, not on every render where the array is a new reference.
  const connectionIds = connections.map((c) => c.id).join(",");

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
  }, [connectionIds]);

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
      addTab();
      return;
    }

    if (!event.shiftKey && event.key.toLowerCase() === "w" && activeTabId) {
      event.preventDefault();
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

  const addTab = useCallback(() => {
    const connection =
      settings.workspace.defaultNewTabConnectionMode === "active"
        ? connections.find((entry) => entry.id === activeConnectionId)
        : undefined;
    const nextTab = makeQueryTab(tabs.length, connection);
    setTabs((current) => [...current, nextTab]);
    setActiveTabId(nextTab.id);
  }, [
    activeConnectionId,
    connections,
    settings.workspace.defaultNewTabConnectionMode,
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
      setTabs([]);
      setActiveTabId(undefined);
      setTabHistory([]);
    } else {
      setTabs(remainingTabs);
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
  }, [activeTabId, tabHistory, tabs]);

  const updateTab = useCallback((tabId: string, patch: Partial<QueryTab>) => {
    setTabs((current) =>
      current.map((tab) => (tab.id === tabId ? { ...tab, ...patch } : tab)),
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

    setTabs(restoredTabs);
    setActiveTabId(nextActiveTabId);
    setTabHistory(nextActiveTabId ? [nextActiveTabId] : []);
  }

  function getScratchpadSession() {
    return makeScratchpadSession(tabs, activeTabId);
  }

  return {
    tabs,
    setTabs,
    activeTab,
    activeTabId,
    dirtyFileTabs,
    setActiveTabId,
    resultsByTab,
    setResultsByTab,
    errorsByTab,
    setErrorsByTab,
    runningTabIds,
    setRunningTabIds,
    addTab,
    closeTab,
    updateTab,
    restoreScratchpadSession,
    getScratchpadSession,
  };
}
