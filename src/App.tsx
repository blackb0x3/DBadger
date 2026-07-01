import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import { message } from "@tauri-apps/plugin-dialog";

import { AppDialogs } from "./components/AppDialogs";
import { AppMainLayout } from "./components/AppMainLayout";
import { AppMenu } from "./components/AppMenu";
import { useAppCommandContext } from "./hooks/useAppCommandContext";
import { useAppSettings } from "./hooks/useAppSettings";
import { useConnections } from "./hooks/useConnections";
import { useGlobalKeyboardShortcuts } from "./hooks/useGlobalKeyboardShortcuts";
import { useLoggerSettings } from "./hooks/useLoggerSettings";
import { useModalState } from "./hooks/useModalState";
import { useProjectWorkspace } from "./hooks/useProjectWorkspace";
import { useProjectSearch } from "./hooks/useProjectSearch";
import { useQueryTabs } from "./hooks/useQueryTabs";
import { useToolWindowManager } from "./hooks/useToolWindowManager";
import { useToasts } from "./hooks/useToasts";
import { useWindowClose } from "./hooks/useWindowClose";
import { APP_THEME_ATTRIBUTE } from "./lib/appearance";
import {
  buildAppMenuModel,
  buildCommandShortcutSections,
  runAppCommand,
} from "./lib/commands/registry";
import { logger } from "./lib/logger";
import type { EditorCommandBridge, ResultsCommandBridge } from "./lib/commands/types";
import {
  appendQueryHistoryEntry,
  clearQueryHistory,
} from "./lib/queryHistory";
import {
  getConnectionForQueryTab,
  isFileQueryTab,
  isQueryTabDirty,
} from "./lib/query";
import {
  recordRecentFile,
  recordRecentProject,
} from "./lib/settings";
import type { ToolWindowId, ToolWindowLayoutState, ToolWindowSide } from "./types";
import type { QueryHistoryEntry } from "./types";
import type { ToolWindowRenderContext } from "./lib/toolWindows";

const COMMAND_SHORTCUT_SECTIONS = buildCommandShortcutSections();
function App() {
  const [isAppMenuOpen, setIsAppMenuOpen] = useState(false);
  const [editorCommands, setEditorCommands] = useState<EditorCommandBridge | null>(
    null,
  );
  const [resultsCommands, setResultsCommands] = useState<ResultsCommandBridge | null>(
    null,
  );
  const [searchFocusNonce, setSearchFocusNonce] = useState(0);
  const [queryHistoryRuntimeQueries, setQueryHistoryRuntimeQueries] = useState<
    Record<string, string>
  >({});

  const {
    isAboutOpen,
    setIsAboutOpen,
    isConnectionManagerOpen,
    setIsConnectionManagerOpen,
    isKeyboardShortcutsOpen,
    setIsKeyboardShortcutsOpen,
    isSettingsOpen,
    setIsSettingsOpen,
    isModalOpen: isAppDialogOpen,
  } = useModalState();

  const { toasts, pushToast, dismissToast, configureToasts } = useToasts();
  const {
    settings,
    savingSettings,
    loadSettings,
    applySettings,
    saveSettings,
    saveSettingsPatch,
    handleTransformSettings,
    handleUpdateSettings,
  } = useAppSettings(pushToast);
  useLoggerSettings(settings.diagnostics.debugConsoleLogging);
  const {
    connections,
    loadingConnections,
    activeConnectionId,
    setActiveConnectionId,
    initConnections,
    applyConnections,
    finishLoading,
    handleSaveConnection,
    handleDeleteConnection,
    handleTestConnection,
    handleLoadSchema,
  } = useConnections(pushToast);
  const {
    activeProject,
    projectTreeState,
    openProject,
    openProjectAtPath,
    closeProject,
    refreshProject,
    toggleNode: toggleProjectNode,
    createFile: createProjectFile,
    createFolder: createProjectFolder,
    renameEntry: renameProjectEntryNode,
    duplicateEntry: duplicateProjectEntryNode,
    deleteEntry: deleteProjectEntryNode,
    restoreProject,
  } = useProjectWorkspace(pushToast, {
    onProjectPathChange: (path) =>
      handleUpdateSettings({ activeProjectRootPath: path }),
    onExpandedPathsChange: (expandedPaths) =>
      handleUpdateSettings({ project: { expandedPaths } }),
    onProjectOpened: (project) =>
      handleTransformSettings((current) => recordRecentProject(current, {
        path: project.rootPath,
        name: project.name,
      })),
    showHiddenFiles: settings.project.showHiddenFiles,
    fileFilterMode: settings.project.fileFilterMode,
    restoreExpandedFolders: settings.project.restoreExpandedFolders,
    savedExpandedPaths: settings.project.expandedPaths,
  });

  const handleQueryHistoryEntry = useCallback((
    entry: QueryHistoryEntry,
    query: string,
  ) => {
    setQueryHistoryRuntimeQueries((current) => ({
      ...current,
      [entry.id]: query,
    }));
    handleTransformSettings((current) => ({
      ...current,
      queryHistory: appendQueryHistoryEntry(current.queryHistory, entry),
    }));
  }, [handleTransformSettings]);

  const {
    tabs,
    activeTab,
    activeWorkspaceTab,
    activeTabId,
    dirtyFileTabs,
    setActiveTabId,
    isActiveTabRunning,
    addTab,
    closeTab,
    updateTab,
    updateTabResultsUi,
    openFile,
    openFilePicker,
    saveActiveTab,
    saveActiveTabAs,
    saveAllTabs,
    saveDirtyFileTabs,
    reconcileRenamedProjectEntry,
    prepareProjectEntryDelete,
    runQuery,
    cancelQuery,
    restoreScratchpadSession,
    getScratchpadSession,
  } = useQueryTabs(
    connections,
    activeConnectionId,
    activeProject?.rootPath,
    settings,
    pushToast,
    isAppDialogOpen,
    {
      onFileOpened: (file) =>
        handleTransformSettings((current) => recordRecentFile(current, file)),
      onFileSaved: (file) =>
        handleTransformSettings((current) => recordRecentFile(current, file)),
      onQueryHistoryEntry: handleQueryHistoryEntry,
    },
  );

  const persistScratchpadsBeforeClose = useCallback(() => {
    return saveSettingsPatch({
      workspace: {
        scratchpadSession: getScratchpadSession(),
      },
    });
  }, [getScratchpadSession, saveSettingsPatch]);

  const {
    closingWindow,
    windowCloseConfirmMode,
    handleControlledClose,
    handleWindowCloseSave,
    handleWindowCloseDiscard,
    handleWindowCloseCancel,
  } = useWindowClose({
    dirtyFileTabs,
    settings,
    saveDirtyFileTabs,
    persistScratchpads: persistScratchpadsBeforeClose,
  });

  const isModalOpen = isAppDialogOpen || windowCloseConfirmMode !== null;

  const handleToolWindowsChange = useCallback(
    (toolWindows: ToolWindowLayoutState) => {
      handleUpdateSettings({
        layout: {
          toolWindows,
        },
      });
    },
    [handleUpdateSettings],
  );

  const {
    toggleToolWindow,
    openToolWindow,
    closeToolWindow,
    moveToolWindow,
    setActiveToolWindow,
    commitToolWindowWidth,
  } = useToolWindowManager(
    settings.layout.toolWindows,
    settings.layout.toolWindowDefaults,
    handleToolWindowsChange,
  );

  const openSearchFileSnapshots = useMemo(() => tabs
    .filter(isFileQueryTab)
    .map((tab) => ({
      path: tab.source.path,
      dirty: isQueryTabDirty(tab),
    })), [tabs]);

  const handleSearchFileReplaced = useCallback((path: string, content: string) => {
    for (const tab of tabs) {
      if (!isFileQueryTab(tab) || tab.source.path !== path) {
        continue;
      }

      updateTab(tab.id, {
        query: content,
        savedQuery: content,
      });
    }
  }, [tabs, updateTab]);

  const {
    searchState,
    setSearchQuery,
    setSearchReplacement,
    setSearchCaseSensitive,
    runSearch,
    cancelSearch,
    applyReplacements,
  } = useProjectSearch({
    project: activeProject,
    showHiddenFiles: settings.project.showHiddenFiles,
    fileFilterMode: settings.project.fileFilterMode,
    autoRefresh: settings.project.findReplaceAutoRefresh,
    openFiles: openSearchFileSnapshots,
    onFileReplaced: handleSearchFileReplaced,
  });

  const handleSearch = useCallback(() => {
    void runSearch();
  }, [runSearch]);

  const handleSearchOpenFile = useCallback((path: string) => {
    void openFile(path);
  }, [openFile]);

  const handleCreateProjectFile = useCallback(async (
    parent: Parameters<typeof createProjectFile>[0],
    name: string,
  ) => {
    const file = await createProjectFile(parent, name);

    if (file) {
      await openFile(file.path);
    }
  }, [createProjectFile, openFile]);

  const handleRenameProjectEntry = useCallback(async (
    node: Parameters<typeof renameProjectEntryNode>[0],
    name: string,
  ) => {
    if (!activeProject) {
      return;
    }

    const oldPath = node?.path ?? activeProject.rootPath;
    const kind = node?.kind ?? "directory";
    const renamed = await renameProjectEntryNode(node, name);

    if (renamed) {
      reconcileRenamedProjectEntry(oldPath, renamed.path, renamed.name, kind);
    }
  }, [activeProject, reconcileRenamedProjectEntry, renameProjectEntryNode]);

  const handleDeleteProjectEntry = useCallback(async (
    node?: Parameters<typeof deleteProjectEntryNode>[0],
  ) => {
    if (!activeProject) {
      return false;
    }

    const path = node?.path ?? activeProject.rootPath;
    const kind = node?.kind ?? "directory";
    const label = node?.name ?? activeProject.name;
    const decision = await message(
      `Delete ${label} permanently from disk? This cannot be undone.`,
      {
        title: "Delete project item",
        kind: "warning",
        buttons: {
          ok: "Delete",
          cancel: "Cancel",
        },
      },
    );

    if (decision === "Cancel") {
      return false;
    }

    const ready = await prepareProjectEntryDelete(path, kind);

    if (!ready) {
      return false;
    }

    return deleteProjectEntryNode(node);
  }, [activeProject, deleteProjectEntryNode, prepareProjectEntryDelete]);

  const handleOpenConnectionManager = useCallback(() => {
    setIsConnectionManagerOpen(true);
  }, [setIsConnectionManagerOpen]);

  const handleClearQueryHistory = useCallback(() => {
    logger.info("queryHistory.clear", {
      entryCount: settings.queryHistory.entries.length,
    });
    setQueryHistoryRuntimeQueries({});
    handleTransformSettings((current) => ({
      ...current,
      queryHistory: clearQueryHistory(current.queryHistory),
    }));
  }, [handleTransformSettings, settings.queryHistory.entries.length]);

  const handleCanOpenQueryHistorySource = useCallback((entry: QueryHistoryEntry) => {
    return entry.source.kind === "file" || tabs.some((tab) => tab.id === entry.source.tabId);
  }, [tabs]);

  const handleOpenQueryHistorySource = useCallback((entry: QueryHistoryEntry) => {
    const existingTab = tabs.find((tab) => tab.id === entry.source.tabId);

    if (existingTab) {
      setActiveTabId(existingTab.id);
      return;
    }

    if (entry.source.kind === "file") {
      void openFile(entry.source.path);
    }
  }, [openFile, setActiveTabId, tabs]);

  const handleCanRerunQueryHistoryEntry = useCallback((entry: QueryHistoryEntry) => {
    return Boolean(
      queryHistoryRuntimeQueries[entry.id] &&
        tabs.some((tab) => tab.id === entry.source.tabId),
    );
  }, [queryHistoryRuntimeQueries, tabs]);

  const handleRerunQueryHistoryEntry = useCallback((entry: QueryHistoryEntry) => {
    const query = queryHistoryRuntimeQueries[entry.id];
    const existingTab = tabs.find((tab) => tab.id === entry.source.tabId);

    if (!query || !existingTab) {
      return;
    }

    setActiveTabId(existingTab.id);
    void runQuery(existingTab.id, query);
  }, [queryHistoryRuntimeQueries, runQuery, setActiveTabId, tabs]);

  const toolWindowContext: ToolWindowRenderContext = useMemo(() => ({
    projectFiles: {
      project: activeProject,
      treeState: projectTreeState,
      onOpenProject: openProject,
      onCloseProject: closeProject,
      onRefreshProject: refreshProject,
      onToggleNode: toggleProjectNode,
      onOpenFile: openFile,
      onCreateFile: handleCreateProjectFile,
      onCreateFolder: createProjectFolder,
      onRenameEntry: handleRenameProjectEntry,
      onDuplicateEntry: duplicateProjectEntryNode,
      onDeleteEntry: handleDeleteProjectEntry,
      onNotify: pushToast,
    },
    databaseSchemas: {
      connections,
      activeConnectionId,
      onActiveConnectionChange: setActiveConnectionId,
      loadChildren: handleLoadSchema,
    },
    searchResults: {
      project: activeProject,
      searchState,
      focusNonce: searchFocusNonce,
      autoRefresh: settings.project.findReplaceAutoRefresh,
      onQueryChange: setSearchQuery,
      onReplacementChange: setSearchReplacement,
      onCaseSensitiveChange: setSearchCaseSensitive,
      onAutoRefreshChange: (findReplaceAutoRefresh) => {
        handleUpdateSettings({
          project: { findReplaceAutoRefresh },
        });
      },
      onSearch: handleSearch,
      onReplaceAll: () => {
        void applyReplacements();
      },
      onReplaceFile: (path) => {
        void applyReplacements([path]);
      },
      onCancel: cancelSearch,
      onOpenFile: handleSearchOpenFile,
    },
    queryHistory: {
      entries: settings.queryHistory.entries,
      enabled: settings.queryHistory.enabled,
      canRerun: handleCanRerunQueryHistoryEntry,
      canOpenSource: handleCanOpenQueryHistorySource,
      onClear: handleClearQueryHistory,
      onRerun: handleRerunQueryHistoryEntry,
      onOpenSource: handleOpenQueryHistorySource,
    },
    onOpenConnectionManager: handleOpenConnectionManager,
  }), [
    activeProject,
    applyReplacements,
    projectTreeState,
    openProject,
    closeProject,
    refreshProject,
    toggleProjectNode,
    openFile,
    handleCreateProjectFile,
    createProjectFolder,
    handleRenameProjectEntry,
    duplicateProjectEntryNode,
    handleDeleteProjectEntry,
    pushToast,
    connections,
    activeConnectionId,
    setActiveConnectionId,
    handleLoadSchema,
    searchState,
    searchFocusNonce,
    settings.project.findReplaceAutoRefresh,
    setSearchQuery,
    setSearchReplacement,
    setSearchCaseSensitive,
    handleUpdateSettings,
    handleSearch,
    cancelSearch,
    handleSearchOpenFile,
    settings.queryHistory.entries,
    settings.queryHistory.enabled,
    handleCanRerunQueryHistoryEntry,
    handleCanOpenQueryHistorySource,
    handleClearQueryHistory,
    handleRerunQueryHistoryEntry,
    handleOpenQueryHistorySource,
    handleOpenConnectionManager,
  ]);

  const initializeApp = useEffectEvent(async () => {
    logger.info("app.initialize.start");
    const [connectionsResult, settingsResult] = await Promise.allSettled([
      initConnections(),
      loadSettings(),
    ]);

    if (connectionsResult.status === "fulfilled") {
      applyConnections(connectionsResult.value);
      logger.info("app.connections.initialized", {
        connectionCount: connectionsResult.value.length,
      });
    } else {
      logger.error("app.connections.initializeFailed", {
        error: connectionsResult.reason,
      });
      pushToast({
        tone: "error",
        title: "Could not load connections",
        message:
          connectionsResult.reason instanceof Error
            ? connectionsResult.reason.message
            : "Unable to read saved connections.",
      });
      finishLoading();
    }

    if (settingsResult.status === "fulfilled") {
      applySettings(settingsResult.value);
      logger.info("app.settings.initialized", {
        restoreProjectOnLaunch:
          settingsResult.value.workspace.restoreProjectOnLaunch,
        restoreScratchpadOnLaunch:
          settingsResult.value.workspace.restoreScratchpadOnLaunch,
        debugConsoleLogging:
          settingsResult.value.diagnostics.debugConsoleLogging,
      });
      if (settingsResult.value.workspace.restoreScratchpadOnLaunch) {
        restoreScratchpadSession(settingsResult.value.workspace.scratchpadSession);
      }
      if (
        settingsResult.value.workspace.restoreProjectOnLaunch &&
        settingsResult.value.activeProjectRootPath
      ) {
        void restoreProject(settingsResult.value.activeProjectRootPath);
      }
    } else {
      logger.error("app.settings.initializeFailed", {
        error: settingsResult.reason,
      });
      pushToast({
        tone: "error",
        title: "Could not load settings",
        message:
          settingsResult.reason instanceof Error
            ? settingsResult.reason.message
            : "Unable to read saved settings.",
      });
    }
  });

  useEffect(() => {
    void initializeApp();
  }, []);

  useEffect(() => {
    if (connections.length === 0) {
      return;
    }

    const savedActiveConnectionId =
      settings.workspace.rememberActiveConnection
        ? settings.workspace.activeConnectionId
        : undefined;

    if (
      savedActiveConnectionId &&
      connections.some((connection) => connection.id === savedActiveConnectionId) &&
      activeConnectionId !== savedActiveConnectionId
    ) {
      setActiveConnectionId(savedActiveConnectionId);
      return;
    }

    if (activeConnectionId && !connections.some((c) => c.id === activeConnectionId)) {
      setActiveConnectionId(connections[0]?.id);
    }
  }, [
    activeConnectionId,
    connections,
    settings.workspace.activeConnectionId,
    settings.workspace.rememberActiveConnection,
    setActiveConnectionId,
  ]);

  const activeTabConnection = useMemo(
    () => getConnectionForQueryTab(activeTab, connections),
    [activeTab, connections],
  );

  useEffect(() => {
    configureToasts({
      maxVisibleToasts: settings.notifications.maxVisibleToasts,
    });
  }, [configureToasts, settings.notifications.maxVisibleToasts]);

  useEffect(() => {
    document.documentElement.setAttribute(
      APP_THEME_ATTRIBUTE,
      settings.appearance.appColorScheme,
    );
  }, [settings.appearance.appColorScheme]);

  useEffect(() => {
    if (settings.workspace.rememberActiveConnection) {
      if (
        settings.workspace.activeConnectionId &&
        settings.workspace.activeConnectionId !== activeConnectionId &&
        connections.some(
          (connection) => connection.id === settings.workspace.activeConnectionId,
        )
      ) {
        return;
      }

      if (settings.workspace.activeConnectionId !== activeConnectionId) {
        handleUpdateSettings({
          workspace: {
            activeConnectionId,
          },
        });
      }
      return;
    }

    if (settings.workspace.activeConnectionId !== undefined) {
      handleUpdateSettings({
        workspace: {
          activeConnectionId: undefined,
        },
      });
    }
  }, [
    activeConnectionId,
    connections,
    handleUpdateSettings,
    settings.workspace.activeConnectionId,
    settings.workspace.rememberActiveConnection,
  ]);

  const handleOpenFindInFiles = useCallback(() => {
    if (!activeProject) {
      return;
    }

    openToolWindow("searchResults");
    setSearchFocusNonce((current) => current + 1);
  }, [activeProject, openToolWindow]);

  useGlobalKeyboardShortcuts({
    isModalOpen,
    onSave: (mode) => {
      if (!activeTab) return;
      if (mode === "saveAll") { void saveAllTabs(); return; }
      if (mode === "saveAs") { void saveActiveTabAs(); return; }
      void saveActiveTab();
    },
    onFindInFiles: handleOpenFindInFiles,
  });

  const handleCancelActiveQuery = useCallback(() => {
    if (!activeTab) {
      return;
    }

    void cancelQuery(activeTab.id);
  }, [activeTab, cancelQuery]);

  const handleToolWindowWidthCommit = useCallback((
    id: ToolWindowId,
    side: ToolWindowSide,
    width: number,
  ) => {
    const dock =
      side === "left"
        ? settings.layout.toolWindows.leftDock
        : settings.layout.toolWindows.rightDock;
    const currentWidth = dock.width;

    if (
      currentWidth !== undefined &&
      Math.abs(currentWidth - width) < 4
    ) {
      return;
    }

    commitToolWindowWidth(id, side, width);
    logger.info("toolWindow.width.committed", { id, side, width });
  }, [commitToolWindowWidth, settings.layout.toolWindows]);

  const handleEditorResultsRatioCommit = useCallback((editorResultsPaneRatio: number) => {
    if (
      Math.abs(
        settings.layout.editorResultsPaneRatio -
          editorResultsPaneRatio,
      ) < 0.005
    ) {
      return;
    }

    handleUpdateSettings({
      layout: { editorResultsPaneRatio },
    });
  }, [handleUpdateSettings, settings.layout.editorResultsPaneRatio]);

  const commandContext = useAppCommandContext({
    activeTab,
    activeTabId,
    tabs,
    project: activeProject,
    settings,
    isQueryRunning: isActiveTabRunning,
    editorCommands,
    resultsCommands,
    addTab,
    openFilePicker,
    openProject,
    closeProject,
    refreshProject,
    closeTab,
    saveActiveTab,
    saveActiveTabAs,
    saveAllTabs,
    openFile,
    openProjectAtPath,
    saveSettingsPatch,
    transformSettings: handleTransformSettings,
    updateSettings: handleUpdateSettings,
    setIsConnectionManagerOpen,
    setIsSettingsOpen,
    setIsAboutOpen,
    setIsKeyboardShortcutsOpen,
    closeApp: handleControlledClose,
    runQuery,
    cancelQuery,
    toggleToolWindow,
    moveToolWindow,
    openFindInFiles: handleOpenFindInFiles,
    pushToast,
  });

  const appMenu = (
    <AppMenu
      open={isAppMenuOpen}
      onOpenChange={setIsAppMenuOpen}
      menuTabs={buildAppMenuModel(commandContext)}
      onSelectCommand={(commandId) => {
        logger.info("command.execute", { commandId });
        void runAppCommand(commandId, commandContext);
      }}
    />
  );

  return (
    <>
      <AppMainLayout
        appMenu={appMenu}
        isAppMenuOpen={isAppMenuOpen}
        activeQueryTab={activeTab}
        activeQueryTabConnection={activeTabConnection}
        dirtyFileCount={dirtyFileTabs.length}
        loadingConnections={loadingConnections}
        settings={settings}
        toolWindowContext={toolWindowContext}
        queryTabsProps={{
          tabs,
          activeTabId,
          connections,
          onSelectTab: setActiveTabId,
          onAddTab: addTab,
          onCloseTab: closeTab,
          onUpdateTab: updateTab,
          onRun: (tabId, query) => {
            void runQuery(tabId, query);
          },
          onCancel: handleCancelActiveQuery,
          running: isActiveTabRunning,
          editorSettings: settings.editor,
          editorColorScheme: settings.appearance.editorColorScheme,
          onEditorBridgeChange: setEditorCommands,
          onLoadSchema: handleLoadSchema,
        }}
        resultsPanelProps={{
          result: activeWorkspaceTab?.execution.result,
          resultRenderKey: activeWorkspaceTab?.execution.resultKey,
          databaseKind: activeWorkspaceTab?.execution.databaseKind,
          error: activeWorkspaceTab?.execution.error,
          running: isActiveTabRunning,
          showColumnTypes: settings.results.showColumnTypes,
          showRowNumbers: settings.results.showRowNumbers,
          settings,
          resultsUiState: activeWorkspaceTab?.resultsUi,
          onResultsUiStateChange: activeWorkspaceTab
            ? (value) => updateTabResultsUi(activeWorkspaceTab.tab.id, value)
            : undefined,
          onRememberDefaultOutputFormat: (databaseKind, format) =>
            handleUpdateSettings({
              results: {
                defaultOutputFormats: {
                  [databaseKind]: format,
                },
              },
            }),
          onCancel: activeTab ? () => void cancelQuery(activeTab.id) : undefined,
          onResultsBridgeChange: setResultsCommands,
        }}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onCloseApp={handleControlledClose}
        onCloseToolWindow={closeToolWindow}
        onSelectToolWindow={setActiveToolWindow}
        onToolWindowWidthCommit={handleToolWindowWidthCommit}
        onEditorResultsRatioCommit={handleEditorResultsRatioCommit}
      />
      <AppDialogs
        connections={connections}
        keyboardShortcutSections={COMMAND_SHORTCUT_SECTIONS}
        settings={settings}
        savingSettings={savingSettings}
        toasts={toasts}
        isAboutOpen={isAboutOpen}
        isConnectionManagerOpen={isConnectionManagerOpen}
        isKeyboardShortcutsOpen={isKeyboardShortcutsOpen}
        isSettingsOpen={isSettingsOpen}
        windowCloseConfirmMode={windowCloseConfirmMode}
        dirtyFileCount={dirtyFileTabs.length}
        closingWindow={closingWindow}
        onCloseAbout={() => setIsAboutOpen(false)}
        onCloseConnectionManager={() => setIsConnectionManagerOpen(false)}
        onCloseKeyboardShortcuts={() => setIsKeyboardShortcutsOpen(false)}
        onCloseSettings={() => setIsSettingsOpen(false)}
        onSaveSettings={saveSettings}
        onSaveConnection={handleSaveConnection}
        onDeleteConnection={handleDeleteConnection}
        onTestConnection={handleTestConnection}
        onNotify={pushToast}
        onWindowCloseSave={() => {
          void handleWindowCloseSave();
        }}
        onWindowCloseDiscard={() => {
          void handleWindowCloseDiscard();
        }}
        onWindowCloseCancel={handleWindowCloseCancel}
        onDismissToast={dismissToast}
      />
    </>
  );
}

export default App;
