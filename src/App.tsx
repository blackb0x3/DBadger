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
import { useSnippets } from "./hooks/useSnippets";
import { useStoredVariables } from "./hooks/useStoredVariables";
import { useToolWindowManager } from "./hooks/useToolWindowManager";
import { useToasts } from "./hooks/useToasts";
import { useWindowClose } from "./hooks/useWindowClose";
import { APP_THEME_ATTRIBUTE } from "./lib/appearance";
import { attachBackendDiagnosticsLogListener } from "./lib/backendLogListener";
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
  clearCompletionCache,
  clearConnectionContext,
} from "./lib/completions";
import {
  getConnectionForQueryTab,
  getDatabaseKindForQueryTab,
  getMongoSchemaDefaultQuery,
  isFileQueryTab,
  isQueryTabDirty,
} from "./lib/query";
import {
  exportAppSettings,
  importAppSettings,
  recordRecentFile,
  recordRecentProject,
  removeRecentFile,
  removeRecentProject,
} from "./lib/settings";
import type { SettingsActionId } from "./lib/settingsSchema";
import { summarizeSnippetForLog } from "./lib/snippets";
import type {
  DatabaseKind,
  EditorNavigationTarget,
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
} from "./types";
import { extractErrorMessage } from "./types";
import type { QueryHistoryEntry, QuerySnippet } from "./types";
import type { SnippetScope } from "./components/SnippetsToolWindow";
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
  const [storedVariablesFocusNonce, setStoredVariablesFocusNonce] = useState(0);
  const [queryHistorySnapshotEntryId, setQueryHistorySnapshotEntryId] =
    useState<string | null>(null);

  const {
    isAboutOpen,
    setIsAboutOpen,
    isConnectionManagerOpen,
    setIsConnectionManagerOpen,
    isKeyboardShortcutsOpen,
    setIsKeyboardShortcutsOpen,
    isNewQueryTabOpen,
    setIsNewQueryTabOpen,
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
    savePreferences,
    savePreferencesTransform,
    saveSessionTransform,
    saveQueryHistory,
    saveAppSnippets,
    saveAppVariables,
    saveToolWindowLayout,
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
    invalidateSchemaCache,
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
      void saveSessionTransform((current) => ({
        ...current,
        activeProjectRootPath: path,
      }), { reason: "project" }),
    onExpandedPathsChange: (expandedPaths) =>
      void saveSessionTransform((current) => ({
        ...current,
        project: {
          ...current.project,
          expandedPaths,
        },
      }), { reason: "project" }),
    onProjectOpened: (project) =>
      void saveSessionTransform((current) => recordRecentProject(current, {
        path: project.rootPath,
        name: project.name,
      }), { reason: "project" }),
    showHiddenFiles: settings.project.showHiddenFiles,
    fileFilterMode: settings.project.fileFilterMode,
    restoreExpandedFolders: settings.project.restoreExpandedFolders,
    savedExpandedPaths: settings.project.expandedPaths,
  });

  const handleQueryHistoryEntry = useCallback((entry: QueryHistoryEntry) => {
    void saveQueryHistory(
      (current) => appendQueryHistoryEntry(current, entry),
      { reason: "queryHistory" },
    );
  }, [saveQueryHistory]);

  const storedVariables = useStoredVariables({
    activeProject,
    appVariables: settings.variables.app,
    saveAppVariables,
    pushToast,
  });
  const snippets = useSnippets({
    activeProject,
    appSnippets: settings.snippets.app,
    saveAppSnippets,
    pushToast,
  });

  const handleRequestNewQueryTab = useCallback(() => {
    setIsNewQueryTabOpen(true);
  }, [setIsNewQueryTabOpen]);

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
    pendingEditorNavigationTarget,
    clearPendingEditorNavigationTarget,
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
    isAppDialogOpen || queryHistorySnapshotEntryId !== null,
    {
      onFileOpened: (file) =>
        void saveSessionTransform(
          (current) => recordRecentFile(current, file),
          { reason: "files" },
        ),
      onFileSaved: (file) => {
        void saveSessionTransform(
          (current) => recordRecentFile(current, file),
          { reason: "files" },
        );
        if (activeProject) {
          refreshProject();
        }
      },
      onQueryHistoryEntry: handleQueryHistoryEntry,
      onRequestNewTab: handleRequestNewQueryTab,
    },
    {
      appVariables: settings.variables.app,
      projectVariables: storedVariables.projectVariables,
      sessionVariables: storedVariables.sessionVariables,
      onMissingParameters: () =>
        setStoredVariablesFocusNonce((current) => current + 1),
    },
  );

  const handleCreateNewQueryTab = useCallback((databaseKind: DatabaseKind) => {
    if (databaseKind !== "mongodb") {
      addTab({ databaseKind });
      setIsNewQueryTabOpen(false);
      return;
    }

    const activeConnection = connections.find(
      (connection) => connection.id === activeConnectionId && connection.kind === "mongodb",
    );
    const connection = activeConnection ??
      connections.find((entry) => entry.kind === "mongodb");

    if (!connection) {
      addTab({ databaseKind });
      setIsNewQueryTabOpen(false);
      return;
    }

    setActiveConnectionId(connection.id);
    void getMongoSchemaDefaultQuery(connection, handleLoadSchema)
      .then((query) => {
        addTab({ databaseKind, connectionId: connection.id, query });
      })
      .catch((error) => {
        logger.warn("queryTab.mongoSchemaDefault.failed", {
          connectionId: connection.id,
          error,
        });
        pushToast({
          tone: "info",
          title: "Using the default MongoDB query",
          message: extractErrorMessage(error),
        });
        addTab({ databaseKind, connectionId: connection.id });
      });
    setIsNewQueryTabOpen(false);
  }, [
    activeConnectionId,
    addTab,
    connections,
    handleLoadSchema,
    pushToast,
    setActiveConnectionId,
    setIsNewQueryTabOpen,
  ]);

  const persistScratchpadsBeforeClose = useCallback(() => {
    return saveSessionTransform((current) => ({
      ...current,
      workspace: {
        ...current.workspace,
        scratchpadSession: getScratchpadSession(),
      },
    }), { reason: "workspace" });
  }, [getScratchpadSession, saveSessionTransform]);

  const {
    closingWindow,
    windowCloseConfirmAction,
    windowCloseConfirmMode,
    handleControlledClose,
    handleControlledReload,
    handleWindowCloseSave,
    handleWindowCloseDiscard,
    handleWindowCloseCancel,
  } = useWindowClose({
    dirtyFileTabs,
    settings,
    saveDirtyFileTabs,
    persistScratchpads: persistScratchpadsBeforeClose,
  });

  const selectedQueryHistorySnapshotEntry = useMemo(
    () =>
      queryHistorySnapshotEntryId
        ? settings.queryHistory.entries.find((entry) => entry.id === queryHistorySnapshotEntryId) ??
          null
        : null,
    [queryHistorySnapshotEntryId, settings.queryHistory.entries],
  );

  const isModalOpen =
    isAppDialogOpen ||
    selectedQueryHistorySnapshotEntry !== null ||
    windowCloseConfirmMode !== null;

  const handleToolWindowsChange = useCallback(
    (toolWindows: ToolWindowLayoutState) => {
      void saveToolWindowLayout(toolWindows);
    },
    [saveToolWindowLayout],
  );

  const {
    toggleToolWindow,
    openToolWindow,
    closeToolWindow,
    moveToolWindow,
    setActiveToolWindow,
    commitToolWindowWidth,
    createFloatingToolWindowModal,
    moveToolWindowToFloatingModal,
    reorderToolWindowTab,
    setActiveFloatingToolWindow,
    moveFloatingToolWindowModal,
    resizeFloatingToolWindowModal,
    raiseFloatingToolWindowModal,
    dockFloatingToolWindowModal,
  } = useToolWindowManager(
    settings.layout.toolWindows,
    settings.layout.toolWindowDefaults,
    handleToolWindowsChange,
  );

  useEffect(() => {
    if (storedVariablesFocusNonce === 0) {
      return;
    }

    openToolWindow("storedVariables");
  }, [openToolWindow, storedVariablesFocusNonce]);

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
    applyReplacement,
    applyLineReplacement,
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

  const handleSearchOpenFile = useCallback((
    path: string,
    target?: Omit<EditorNavigationTarget, "path">,
  ) => {
    void openFile(path, target);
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
    setQueryHistorySnapshotEntryId(null);
    void saveQueryHistory(clearQueryHistory, { reason: "queryHistory" });
  }, [saveQueryHistory, settings.queryHistory.entries.length]);

  const handleSettingsAction = useCallback(async (
    actionId: SettingsActionId,
    draftSettings: typeof settings = settings,
  ) => {
    switch (actionId) {
      case "queryHistory.clear": {
        logger.info("queryHistory.clear", {
          entryCount: draftSettings.queryHistory.entries.length,
        });
        setQueryHistorySnapshotEntryId(null);
        const nextSettings = {
          ...draftSettings,
          queryHistory: clearQueryHistory(draftSettings.queryHistory),
        };
        await saveQueryHistory(clearQueryHistory, { reason: "queryHistory" });
        return nextSettings;
      }
      case "recentFiles.clear":
        await saveSessionTransform((current) => ({
          ...current,
          recentFiles: [],
        }), { reason: "files" });
        return {
          ...draftSettings,
          recentFiles: [],
        };
      case "recentProjects.clear":
        await saveSessionTransform((current) => ({
          ...current,
          recentProjects: [],
        }), { reason: "project" });
        return {
          ...draftSettings,
          recentProjects: [],
        };
      case "scratchpad.clear": {
        const nextSettings = {
          ...draftSettings,
          workspace: {
            ...draftSettings.workspace,
            scratchpadSession: { tabs: [] },
          },
        };
        await saveSessionTransform((current) => ({
          ...current,
          workspace: {
            ...current.workspace,
            scratchpadSession: { tabs: [] },
          },
        }), { reason: "workspace" });
        return nextSettings;
      }
      case "schemaCache.clear":
        for (const connection of connections) {
          invalidateSchemaCache(connection.id);
          clearCompletionCache(connection.id);
        }
        clearConnectionContext();
        logger.info("schemaCache.clearAll", {
          connectionCount: connections.length,
        });
        pushToast({
          tone: "success",
          title: "Schema caches cleared",
          message: "Schema and completion caches were cleared for all saved connections.",
        });
        return;
      case "settings.export.preferences":
        await exportAppSettings(draftSettings, "preferences");
        return;
      case "settings.export.preferencesAndLibraries":
        await exportAppSettings(draftSettings, "preferencesAndLibraries");
        return;
      case "settings.export.fullBackup":
        await exportAppSettings(draftSettings, "fullBackup");
        return;
      case "settings.import": {
        const imported = await importAppSettings();
        if (!imported) {
          return;
        }
        applySettings(imported);
        pushToast({
          tone: "success",
          title: "Settings imported",
          message: "DBadger local settings were updated from the selected file.",
        });
        return imported;
      }
    }
  }, [
    applySettings,
    connections,
    invalidateSchemaCache,
    pushToast,
    saveQueryHistory,
    saveSessionTransform,
    settings,
  ]);

  const handleOpenQueryHistoryEntry = useCallback((entry: QueryHistoryEntry) => {
    logger.info("queryHistory.snapshot.open", {
      entryId: entry.id,
      connectionId: entry.connectionId,
      connectionKind: entry.connectionKind,
      status: entry.status,
      resultSetCount: entry.resultSetCount,
    });
    setQueryHistorySnapshotEntryId(entry.id);
  }, []);

  const handleCreateQueryTabFromHistory = useCallback((entry: QueryHistoryEntry) => {
    logger.info("queryHistory.tab.create", {
      entryId: entry.id,
      connectionId: entry.connectionId,
      connectionKind: entry.connectionKind,
      queryLength: entry.query.length,
    });
    addTab({
      query: entry.query,
      databaseKind: entry.connectionKind,
      connectionId: connections.some((connection) => connection.id === entry.connectionId)
        ? entry.connectionId
        : undefined,
    });
  }, [addTab, connections]);

  const handleCreateQueryTabFromSnippet = useCallback((
    scope: SnippetScope,
    snippet: QuerySnippet,
  ) => {
    const activeConnection = connections.find(
      (connection) => connection.id === activeConnectionId,
    );
    const matchingConnectionId =
      activeConnection && snippet.databaseKinds.includes(activeConnection.kind)
        ? activeConnection.id
        : null;

    logger.info("snippets.tab.create", {
      ...summarizeSnippetForLog(snippet, scope),
      activeConnectionMatched: Boolean(matchingConnectionId),
    });
    addTab({
      title: snippet.name,
      query: snippet.query,
      databaseKind: snippet.databaseKinds[0],
      connectionId: matchingConnectionId ?? undefined,
    });
  }, [activeConnectionId, addTab, connections]);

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
      onInvalidateConnectionSchemaCache: invalidateSchemaCache,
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
        void savePreferencesTransform((current) => ({
          ...current,
          project: {
            ...current.project,
            findReplaceAutoRefresh,
          },
        }), { reason: "settings" });
      },
      onSearch: handleSearch,
      onReplaceAll: () => {
        void applyReplacements();
      },
      onReplaceFile: (path) => {
        void applyReplacements([path]);
      },
      onReplaceMatch: (path, occurrenceIndex) => {
        void applyReplacement(path, occurrenceIndex);
      },
      onReplaceLine: (path, lineNumber) => {
        void applyLineReplacement(path, lineNumber);
      },
      onCancel: cancelSearch,
      onOpenFile: handleSearchOpenFile,
    },
    queryHistory: {
      entries: settings.queryHistory.entries,
      enabled: settings.queryHistory.enabled,
      onClear: handleClearQueryHistory,
      onOpenEntry: handleOpenQueryHistoryEntry,
      onCreateQueryTab: handleCreateQueryTabFromHistory,
    },
    snippets: {
      appSnippets: settings.snippets.app,
      projectSnippets: snippets.projectSnippets,
      projectAvailable: Boolean(activeProject),
      activeDatabaseKind: connections.find((connection) => connection.id === activeConnectionId)?.kind,
      onSaveSnippet: snippets.saveSnippet,
      onDeleteSnippet: snippets.deleteSnippet,
      onCreateQueryTab: handleCreateQueryTabFromSnippet,
      onImportSnippets: snippets.importSnippets,
      onExportSnippets: snippets.exportSnippets,
      onNotify: pushToast,
    },
    diagnosticsLogs: {},
    storedVariables: {
      activeTab,
      databaseKind: getDatabaseKindForQueryTab(activeTab, connections),
      appVariables: settings.variables.app,
      projectVariables: storedVariables.projectVariables,
      sessionVariables: storedVariables.sessionVariables,
      projectAvailable: Boolean(activeProject),
      onSaveVariable: (request) =>
        storedVariables.saveVariable(request, { activeTab, updateTab }),
      onDeleteVariable: (variable) =>
        storedVariables.deleteVariable(variable, { activeTab, updateTab }),
      onCreateMissing: (scope, names) =>
        storedVariables.createMissingVariables(scope, names, {
          activeTab,
          updateTab,
        }),
      onNotify: pushToast,
    },
    onOpenConnectionManager: handleOpenConnectionManager,
  }), [
    activeProject,
    applyReplacements,
    applyReplacement,
    applyLineReplacement,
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
    invalidateSchemaCache,
    searchState,
    searchFocusNonce,
    settings.project.findReplaceAutoRefresh,
    setSearchQuery,
    setSearchReplacement,
    setSearchCaseSensitive,
    savePreferencesTransform,
    handleSearch,
    cancelSearch,
    handleSearchOpenFile,
    settings.queryHistory.entries,
    settings.queryHistory.enabled,
    settings.snippets.app,
    settings.variables.app,
    storedVariables,
    snippets,
    activeTab,
    updateTab,
    handleClearQueryHistory,
    handleOpenQueryHistoryEntry,
    handleCreateQueryTabFromHistory,
    handleCreateQueryTabFromSnippet,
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
    let detach: (() => void) | undefined;
    let disposed = false;

    void attachBackendDiagnosticsLogListener().then((nextDetach) => {
      if (disposed) {
        nextDetach?.();
        return;
      }

      detach = nextDetach;
    });

    return () => {
      disposed = true;
      detach?.();
    };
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
        void saveSessionTransform((current) => ({
          ...current,
          workspace: {
            ...current.workspace,
            activeConnectionId,
          },
        }), { reason: "workspace" });
      }
      return;
    }

    if (settings.workspace.activeConnectionId !== undefined) {
      void saveSessionTransform((current) => ({
        ...current,
        workspace: {
          ...current.workspace,
          activeConnectionId: undefined,
        },
      }), { reason: "workspace" });
    }
  }, [
    activeConnectionId,
    connections,
    saveSessionTransform,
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

    void savePreferencesTransform((current) => ({
      ...current,
      layout: {
        ...current.layout,
        editorResultsPaneRatio,
      },
    }), { reason: "settings" });
  }, [savePreferencesTransform, settings.layout.editorResultsPaneRatio]);

  const commandContext = useAppCommandContext({
    activeTab,
    activeTabId,
    tabs,
    project: activeProject,
    settings,
    isQueryRunning: isActiveTabRunning,
    editorCommands,
    resultsCommands,
    addTab: handleRequestNewQueryTab,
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
    updatePreferences: (transform) => {
      void savePreferencesTransform(transform, { reason: "settings" });
    },
    removeRecentFile: (path) => {
      void saveSessionTransform(
        (current) => removeRecentFile(current, path),
        { reason: "files" },
      );
    },
    removeRecentProject: (path) => {
      void saveSessionTransform(
        (current) => removeRecentProject(current, path),
        { reason: "project" },
      );
    },
    clearRecentFiles: () =>
      saveSessionTransform((current) => ({
        ...current,
        recentFiles: [],
      }), { reason: "files" }),
    clearRecentProjects: () =>
      saveSessionTransform((current) => ({
        ...current,
        recentProjects: [],
      }), { reason: "project" }),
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
          onAddTab: handleRequestNewQueryTab,
          onCloseTab: closeTab,
          onUpdateTab: updateTab,
          onRun: (tabId, query) => {
            void runQuery(tabId, query);
          },
          onCancel: handleCancelActiveQuery,
          running: isActiveTabRunning,
          editorSettings: settings.editor,
          editorColorScheme: settings.appearance.editorColorScheme,
          pendingEditorNavigationTarget,
          onPendingEditorNavigationTargetApplied: clearPendingEditorNavigationTarget,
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
            void savePreferencesTransform((current) => ({
              ...current,
              results: {
                ...current.results,
                defaultOutputFormats: {
                  ...current.results.defaultOutputFormats,
                  [databaseKind]: format,
                },
              },
            }), { reason: "settings" }),
          onCancel: activeTab ? () => void cancelQuery(activeTab.id) : undefined,
          onResultsBridgeChange: setResultsCommands,
        }}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onReloadApp={handleControlledReload}
        onCloseToolWindow={closeToolWindow}
        onSelectToolWindow={setActiveToolWindow}
        onSelectFloatingToolWindow={setActiveFloatingToolWindow}
        onToolWindowWidthCommit={handleToolWindowWidthCommit}
        onMoveToolWindow={moveToolWindow}
        onCreateFloatingToolWindow={createFloatingToolWindowModal}
        onMoveToolWindowToFloatingModal={moveToolWindowToFloatingModal}
        onReorderToolWindowTab={reorderToolWindowTab}
        onMoveFloatingToolWindowModal={moveFloatingToolWindowModal}
        onResizeFloatingToolWindowModal={resizeFloatingToolWindowModal}
        onRaiseFloatingToolWindowModal={raiseFloatingToolWindowModal}
        onDockFloatingToolWindowModal={dockFloatingToolWindowModal}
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
        isNewQueryTabOpen={isNewQueryTabOpen}
        isSettingsOpen={isSettingsOpen}
        queryHistorySnapshotEntry={selectedQueryHistorySnapshotEntry}
        windowCloseConfirmMode={windowCloseConfirmMode}
        windowCloseConfirmAction={windowCloseConfirmAction}
        dirtyFileCount={dirtyFileTabs.length}
        closingWindow={closingWindow}
        onCloseAbout={() => setIsAboutOpen(false)}
        onCloseConnectionManager={() => setIsConnectionManagerOpen(false)}
        onCloseKeyboardShortcuts={() => setIsKeyboardShortcutsOpen(false)}
        onCloseNewQueryTab={() => setIsNewQueryTabOpen(false)}
        onCloseQueryHistorySnapshot={() => setQueryHistorySnapshotEntryId(null)}
        onCloseSettings={() => setIsSettingsOpen(false)}
        onCreateNewQueryTab={handleCreateNewQueryTab}
        onSaveSettings={(nextSettings) =>
          savePreferences(nextSettings, { reason: "settings" })
        }
        onSettingsAction={handleSettingsAction}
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
