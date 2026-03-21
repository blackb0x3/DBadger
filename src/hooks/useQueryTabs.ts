import { join } from "@tauri-apps/api/path";
import { message } from "@tauri-apps/plugin-dialog";
import {
  startTransition,
  useEffect,
  useEffectEvent,
  useState,
} from "react";
import {
  isFileQueryTab,
  isQueryTabDirty,
  makeScratchpadSession,
  makeFileQueryTab,
  makeQueryTab,
  restoreScratchpadTab,
} from "../lib/query";
import {
  pickQueryFile,
  promptSaveQueryFile,
  readQueryFile,
  writeQueryFile,
} from "../lib/projectFiles";
import { invokeCancelQuery, invokeExecuteQuery } from "../lib/ipc";
import {
  getLastViewedCycleTabIds,
  modulo,
  recordTabVisit,
  resolveTabIdAfterClose,
  resolveNextTabId,
} from "../lib/tabs";
import {
  extractErrorMessage,
  type AppSettings,
  type AppToast,
  type ConnectionConfig,
  type QueryResultState,
  type QueryTab,
  type ScratchpadSession,
} from "../types";

interface TabSwitchSession {
  modifierKey: "Control" | "Meta";
  candidateTabIds: string[];
  selectedIndex: number;
}

interface CloseTabOptions {
  nextActiveTabMode?: "history" | "sequence";
}

export function useQueryTabs(
  connections: ConnectionConfig[],
  activeConnectionId: string | undefined,
  projectRootPath: string | undefined,
  settings: AppSettings,
  pushToast: (toast: Omit<AppToast, "id">) => void,
  isModalOpen: () => boolean,
  callbacks?: {
    onFileOpened?: (file: { path: string; name: string }) => void;
    onFileSaved?: (file: { path: string; name: string }) => void;
  },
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

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const dirtyFileTabs = tabs.filter(
    (tab) => isFileQueryTab(tab) && isQueryTabDirty(tab),
  );

  // Sync tabs with connections
  useEffect(() => {
    setTabs((currentTabs) => {
      return currentTabs.map((tab) =>
        tab.connectionId &&
        !connections.some((connection) => connection.id === tab.connectionId)
          ? { ...tab, connectionId: undefined }
          : tab,
      );
    });
  }, [connections]);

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
      if (isModalOpen()) {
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

    if (isModalOpen()) {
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

  function addTab() {
    const connection =
      settings.workspace.defaultNewTabConnectionMode === "active"
        ? connections.find((entry) => entry.id === activeConnectionId)
        : undefined;
    const nextTab = makeQueryTab(tabs.length, connection);
    setTabs((current) => [...current, nextTab]);
    setActiveTabId(nextTab.id);
  }

  async function closeTab(tabId: string, options?: CloseTabOptions) {
    const tabToClose = tabs.find((tab) => tab.id === tabId);
    const nextActiveTabId =
      activeTabId === tabId && options?.nextActiveTabMode === "sequence"
        ? resolveTabIdAfterClose(tabs, tabId)
        : undefined;

    if (
      tabToClose &&
      isQueryTabDirty(tabToClose) &&
      settings.workspace.confirmBeforeClosingDirtyTabs
    ) {
      const closeDecision = await message(
        `Save changes to ${tabToClose.title} before closing?`,
        {
          title: "Unsaved changes",
          kind: "warning",
          buttons: {
            yes: "Save",
            no: "Discard",
            cancel: "Cancel",
          },
        },
      );

      if (closeDecision === "Cancel") {
        return false;
      }

      if (closeDecision === "Save") {
        const saved = await saveTab(tabToClose);

        if (!saved) {
          return false;
        }
      }
    }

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

    return true;
  }

  function updateTab(tabId: string, patch: Partial<QueryTab>) {
    setTabs((current) =>
      current.map((tab) => (tab.id === tabId ? { ...tab, ...patch } : tab)),
    );
  }

  async function openFile(path: string) {
    const existingTab = tabs.find(
      (tab) => isFileQueryTab(tab) && tab.source.path === path,
    );

    if (existingTab) {
      setActiveTabId(existingTab.id);
      callbacks?.onFileOpened?.({
        path,
        name: existingTab.title,
      });
      return true;
    }

    try {
      const file = await readQueryFile(path);
      const nextTab = makeFileQueryTab({
        path: file.path,
        title: file.name,
        query: file.query,
        connectionId: activeConnectionId,
      });
      setTabs((current) => [...current, nextTab]);
      setActiveTabId(nextTab.id);
      callbacks?.onFileOpened?.({
        path: file.path,
        name: file.name,
      });
      return true;
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not open file",
        message: extractErrorMessage(error),
      });
      return false;
    }
  }

  async function openFilePicker() {
    try {
      const path = await pickQueryFile(projectRootPath);

      if (!path) {
        return;
      }

      await openFile(path);
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not open file",
        message: extractErrorMessage(error),
      });
    }
  }

  async function saveActiveTab() {
    if (!activeTab) {
      return false;
    }

    return saveTab(activeTab);
  }

  async function saveActiveTabAs() {
    if (!activeTab) {
      return false;
    }

    return saveTabAs(activeTab);
  }

  async function saveAllTabs() {
    const saveCandidates = tabs.filter((tab) =>
      isFileQueryTab(tab) ? isQueryTabDirty(tab) : true,
    );
    let savedCount = 0;

    for (const tab of saveCandidates) {
      const saved = await saveTab(tab, { notifySuccess: false });

      if (!saved) {
        pushToast({
          tone: "info",
          title: "Save All canceled",
          message:
            savedCount > 0
              ? `${savedCount} tab${savedCount === 1 ? "" : "s"} saved before canceling.`
              : "No tabs were saved.",
        });
        return savedCount;
      }

      savedCount += 1;
    }

    pushToast({
      tone: "success",
      title: "Save All finished",
      message:
        savedCount > 0
          ? `${savedCount} tab${savedCount === 1 ? "" : "s"} saved.`
          : "Nothing needed saving.",
    });

    return savedCount;
  }

  async function saveDirtyFileTabs() {
    let savedCount = 0;

    for (const tab of tabs) {
      if (!isFileQueryTab(tab) || !isQueryTabDirty(tab)) {
        continue;
      }

      const saved = await saveTab(tab, { notifySuccess: false });

      if (!saved) {
        return false;
      }

      savedCount += 1;
    }

    if (savedCount > 0) {
      pushToast({
        tone: "success",
        title: "Files saved",
        message: `${savedCount} file tab${savedCount === 1 ? "" : "s"} saved.`,
      });
    }

    return true;
  }

  async function saveTab(
    tab: QueryTab,
    options?: { notifySuccess?: boolean },
  ) {
    if (isFileQueryTab(tab)) {
      return saveTabToPath(tab, tab.source.path, options);
    }

    return saveTabAs(tab, options);
  }

  async function saveTabAs(
    tab: QueryTab,
    options?: { notifySuccess?: boolean },
  ) {
    try {
      const defaultPath = isFileQueryTab(tab)
        ? tab.source.path
        : projectRootPath
          ? await join(
              projectRootPath,
              `${sanitizeFileName(tab.title || "query")}.sql`,
            )
          : undefined;
      const selectedPath = await promptSaveQueryFile(defaultPath);

      if (!selectedPath) {
        return false;
      }

      return saveTabToPath(tab, selectedPath, options);
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not save file",
        message: extractErrorMessage(error),
      });
      return false;
    }
  }

  async function saveTabToPath(
    tab: QueryTab,
    path: string,
    options?: { notifySuccess?: boolean },
  ) {
    try {
      const savedFile = await writeQueryFile(path, tab.query);

      setTabs((current) =>
        current.map((entry) =>
          entry.id === tab.id
            ? {
                ...entry,
                title: savedFile.name,
                source: {
                  kind: "file",
                  path: savedFile.path,
                },
                savedQuery: tab.query,
              }
            : entry,
        ),
      );

      callbacks?.onFileSaved?.({
        path: savedFile.path,
        name: savedFile.name,
      });

      if (options?.notifySuccess ?? true) {
        pushToast({
          tone: "success",
          title: "File saved",
          message: savedFile.path,
        });
      }

      return true;
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not save file",
        message: extractErrorMessage(error),
      });
      return false;
    }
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
        [activeTab.id]:
          "Enter a query or select non-empty text before running.",
      }));
      return;
    }

    setRunningTabIds((current) => new Set(current).add(activeTab.id));
    setErrorsByTab((current) => ({
      ...current,
      [activeTab.id]: undefined,
    }));

    try {
      const result = await invokeExecuteQuery(
        connection,
        query,
        settings.results.rowLimit,
        activeTab.id,
      );

      startTransition(() => {
        setResultsByTab((current) => ({
          ...current,
          [activeTab.id]: {
            databaseKind: connection.kind,
            execution: result,
          },
        }));
      });
    } catch (error) {
      setErrorsByTab((current) => ({
        ...current,
        [activeTab.id]:
          extractErrorMessage(error),
      }));
    } finally {
      setRunningTabIds((current) => {
        const next = new Set(current);
        next.delete(activeTab.id);
        return next;
      });
    }
  }

  async function cancelQuery(tabId: string) {
    try {
      await invokeCancelQuery(tabId);
    } catch {
      // Best-effort: query may have already finished
    }
  }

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
    activeTab,
    activeTabId,
    dirtyFileTabs,
    setActiveTabId,
    resultsByTab,
    errorsByTab,
    runningTabIds,
    addTab,
    closeTab,
    updateTab,
    openFile,
    openFilePicker,
    saveActiveTab,
    saveActiveTabAs,
    saveAllTabs,
    saveDirtyFileTabs,
    runQuery,
    cancelQuery,
    restoreScratchpadSession,
    getScratchpadSession,
  };
}

function sanitizeFileName(value: string) {
  const trimmed = value.trim();
  const sanitized = trimmed.replace(/[<>:"/\\|?*]/g, "-");
  return sanitized.length > 0 ? sanitized : "query";
}
