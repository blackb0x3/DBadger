import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";

import { AppMenu } from "./components/AppMenu";
import { ConnectionManager } from "./components/ConnectionManager";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { QueryTabs } from "./components/QueryTabs";
import { ResultsPanel } from "./components/ResultsPanel";
import { SettingsPanel } from "./components/SettingsPanel";
import { SplitPane } from "./components/SplitPane";
import { ToastViewport } from "./components/ToastViewport";
import { useAppSettings } from "./hooks/useAppSettings";
import { useConnections } from "./hooks/useConnections";
import { useModalState } from "./hooks/useModalState";
import { useProjectWorkspace } from "./hooks/useProjectWorkspace";
import { useProjectSearch } from "./hooks/useProjectSearch";
import { useQueryTabs } from "./hooks/useQueryTabs";
import { useToolWindowManager } from "./hooks/useToolWindowManager";
import { useToasts } from "./hooks/useToasts";
import { APP_THEME_ATTRIBUTE } from "./lib/appearance";
import {
  buildAppMenuModel,
  buildCommandShortcutSections,
  runAppCommand,
} from "./lib/commands/registry";
import type {
  AppCommandContext,
  CommandShortcutSection,
  EditorCommandBridge,
  ResultsCommandBridge,
} from "./lib/commands/types";
import { databaseLabel } from "./lib/query";
import {
  fetchCompletionEntities,
  setCompletionEntities,
} from "./lib/completions";
import {
  DEFAULT_APP_SETTINGS,
  exportAppSettings,
  recordRecentFile,
  recordRecentProject,
  removeRecentFile,
  removeRecentProject,
} from "./lib/settings";
import type { ToolWindowLayoutState } from "./types";
import {
  getToolWindowSide,
  type ToolWindowRenderContext,
} from "./lib/toolWindows";
import { ToolWindowHost } from "./components/ToolWindowHost";

const COMMAND_SHORTCUT_SECTIONS = buildCommandShortcutSections();
const DOCUMENTATION_URL = "https://github.com/blackb0x3/DBadger#readme";
const GETTING_STARTED_URL = "https://github.com/blackb0x3/DBadger/blob/main/README.md";
const WHATS_NEW_URL = "https://github.com/blackb0x3/DBadger/releases";

function App() {
  const [isAppMenuOpen, setIsAppMenuOpen] = useState(false);
  const [editorCommands, setEditorCommands] = useState<EditorCommandBridge | null>(
    null,
  );
  const [resultsCommands, setResultsCommands] = useState<ResultsCommandBridge | null>(
    null,
  );
  const [searchFocusNonce, setSearchFocusNonce] = useState(0);

  const {
    isAboutOpen,
    setIsAboutOpen,
    isConnectionManagerOpen,
    setIsConnectionManagerOpen,
    isKeyboardShortcutsOpen,
    setIsKeyboardShortcutsOpen,
    isSettingsOpen,
    setIsSettingsOpen,
    windowCloseConfirmMode,
    setWindowCloseConfirmMode,
    closingWindow,
    setClosingWindow,
    isModalOpen,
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
  const {
    connections,
    loadingConnections,
    activeConnectionId,
    activeConnection,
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

  const {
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
  } = useQueryTabs(
    connections,
    activeConnectionId,
    activeProject?.rootPath,
    settings,
    pushToast,
    isModalOpen,
    {
      onFileOpened: (file) =>
        handleTransformSettings((current) => recordRecentFile(current, file)),
      onFileSaved: (file) =>
        handleTransformSettings((current) => recordRecentFile(current, file)),
    },
  );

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

  const {
    searchState,
    setSearchQuery,
    setSearchCaseSensitive,
    runSearch,
    cancelSearch,
  } = useProjectSearch({
    project: activeProject,
    showHiddenFiles: settings.project.showHiddenFiles,
    fileFilterMode: settings.project.fileFilterMode,
  });

  const projectFilesOpen =
    settings.layout.toolWindows.openIds.includes("projectFiles");
  const projectFilesSide =
    getToolWindowSide(settings.layout.toolWindows, "projectFiles") ?? "left";
  const databaseSchemasOpen =
    settings.layout.toolWindows.openIds.includes("databaseSchemas");
  const databaseSchemasSide =
    getToolWindowSide(settings.layout.toolWindows, "databaseSchemas") ?? "left";
  const searchResultsOpen =
    settings.layout.toolWindows.openIds.includes("searchResults");
  const searchResultsSide =
    getToolWindowSide(settings.layout.toolWindows, "searchResults") ?? "left";

  const handleSearch = useCallback(() => {
    void runSearch();
  }, [runSearch]);

  const handleSearchOpenFile = useCallback((path: string) => {
    void openFile(path);
  }, [openFile]);

  const handleOpenConnectionManager = useCallback(() => {
    setIsConnectionManagerOpen(true);
  }, [setIsConnectionManagerOpen]);

  const toolWindowContext: ToolWindowRenderContext = useMemo(() => ({
    projectFiles: {
      project: activeProject,
      treeState: projectTreeState,
      onOpenProject: openProject,
      onCloseProject: closeProject,
      onRefreshProject: refreshProject,
      onToggleNode: toggleProjectNode,
      onOpenFile: openFile,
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
      onQueryChange: setSearchQuery,
      onCaseSensitiveChange: setSearchCaseSensitive,
      onSearch: handleSearch,
      onCancel: cancelSearch,
      onOpenFile: handleSearchOpenFile,
    },
    onOpenConnectionManager: handleOpenConnectionManager,
  }), [
    activeProject,
    projectTreeState,
    openProject,
    closeProject,
    refreshProject,
    toggleProjectNode,
    openFile,
    connections,
    activeConnectionId,
    setActiveConnectionId,
    handleLoadSchema,
    searchState,
    searchFocusNonce,
    setSearchQuery,
    setSearchCaseSensitive,
    handleSearch,
    cancelSearch,
    handleSearchOpenFile,
    handleOpenConnectionManager,
  ]);

  const initializeApp = useEffectEvent(async () => {
    const [connectionsResult, settingsResult] = await Promise.allSettled([
      initConnections(),
      loadSettings(),
    ]);

    if (connectionsResult.status === "fulfilled") {
      applyConnections(connectionsResult.value);
    } else {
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

  // Initialization effect
  useEffect(() => {
    void initializeApp();
  }, []);

  // Connection-activeConnectionId sync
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

  // Pre-warm the completion entity cache as soon as the active connection is
  // known, mirroring Azure Data Studio's UpdateLanguageServiceOnConnection
  // pattern. This ensures schema entities are ready before the user's first
  // autocomplete trigger in the editor.
  useEffect(() => {
    if (!activeConnection) return;
    fetchCompletionEntities(activeConnection, handleLoadSchema)
      .then((entities) => {
        setCompletionEntities(entities);
      })
      .catch(() => {
        // Silently ignored — QueryTabs has its own fetch with error logging
      });
  }, [activeConnection?.id]); // eslint-disable-line react-hooks/exhaustive-deps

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

  async function finishWindowClose() {
    setClosingWindow(true);

    try {
      await getCurrentWindow().destroy();
    } finally {
      setClosingWindow(false);
    }
  }

  async function persistScratchpadsBeforeClose() {
    return saveSettingsPatch({
      workspace: {
        scratchpadSession: getScratchpadSession(),
      },
    });
  }

  async function handleWindowCloseSave() {
    setClosingWindow(true);

    try {
      const saved = await saveDirtyFileTabs();

      if (!saved) {
        return;
      }

      const preserved = await persistScratchpadsBeforeClose();

      if (!preserved) {
        return;
      }

      setWindowCloseConfirmMode(null);
      await finishWindowClose();
    } finally {
      setClosingWindow(false);
    }
  }

  async function handleWindowCloseDiscard() {
    setClosingWindow(true);

    try {
      const preserved = await persistScratchpadsBeforeClose();

      if (!preserved) {
        return;
      }

      setWindowCloseConfirmMode(null);
      await finishWindowClose();
    } finally {
      setClosingWindow(false);
    }
  }

  function handleWindowCloseCancel() {
    if (closingWindow) {
      return;
    }

    setWindowCloseConfirmMode(null);
  }

  async function requestControlledClose() {
    if (closingWindow) {
      return;
    }

    const hasDirtyFiles = dirtyFileTabs.length > 0;

    if (hasDirtyFiles && settings.workspace.confirmBeforeClosingDirtyTabs) {
      setWindowCloseConfirmMode("unsavedChanges");
      return;
    }

    if (settings.workspace.confirmBeforeClosingWindow) {
      setWindowCloseConfirmMode("confirmClose");
      return;
    }

    if (!hasDirtyFiles) {
      const preserved = await persistScratchpadsBeforeClose();

      if (!preserved) {
        return;
      }

      await finishWindowClose();
      return;
    }

    const preserved = await persistScratchpadsBeforeClose();

    if (!preserved) {
      return;
    }

    await finishWindowClose();
  }

  const handleWindowCloseRequested = useEffectEvent(async () => {
    await requestControlledClose();
  });

  function handleControlledClose() {
    void requestControlledClose();
  }

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    void (async () => {
      unlisten = await getCurrentWindow().onCloseRequested(async (event) => {
        event.preventDefault();
        void handleWindowCloseRequested();
      });
    })();

    return () => {
      unlisten?.();
    };
  }, []);

  const handleSaveShortcut = useEffectEvent((mode: "save" | "saveAs" | "saveAll") => {
    if (!activeTab) return;
    if (mode === "saveAll") { void saveAllTabs(); return; }
    if (mode === "saveAs") { void saveActiveTabAs(); return; }
    void saveActiveTab();
  });

  const handleOpenFindInFiles = useCallback(() => {
    if (!activeProject) {
      return;
    }

    openToolWindow("searchResults");
    setSearchFocusNonce((current) => current + 1);
  }, [activeProject, openToolWindow]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isConnectionManagerOpen || isKeyboardShortcutsOpen || isSettingsOpen) {
        return;
      }

      if (!(event.ctrlKey || event.metaKey)) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === "s") {
        event.preventDefault();
        if (event.altKey) { handleSaveShortcut("saveAll"); return; }
        if (event.shiftKey) { handleSaveShortcut("saveAs"); return; }
        handleSaveShortcut("save");
        return;
      }

      if (key === "f" && event.shiftKey && !event.altKey) {
        event.preventDefault();
        handleOpenFindInFiles();
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    handleOpenFindInFiles,
    isConnectionManagerOpen,
    isKeyboardShortcutsOpen,
    isSettingsOpen,
  ]);

  const handleExportSettings = useCallback(async () => {
    try {
      const destination = await exportAppSettings(settings);
      if (!destination) {
        return;
      }

      pushToast({
        tone: "success",
        title: "Settings exported",
        message: `Saved a JSON snapshot to ${destination}.`,
      });
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not export settings",
        message: error instanceof Error ? error.message : "Unable to export settings.",
      });
    }
  }, [pushToast, settings]);

  const handleExportActiveResults = useCallback(
    async (format: "csv" | "json") => {
      if (!resultsCommands) {
        return;
      }

      try {
        const destination = await resultsCommands.export(format);

        if (!destination) {
          return;
        }

        const activeLabel = resultsCommands.getActiveResultLabel();
        const targetLabel = activeLabel ? `"${activeLabel}"` : "the active results";

        pushToast({
          tone: "success",
          title: "Results exported",
          message: `Saved ${targetLabel} as ${format.toUpperCase()} to ${destination}.`,
        });
      } catch (error) {
        pushToast({
          tone: "error",
          title: `Could not export ${format.toUpperCase()} results`,
          message: error instanceof Error ? error.message : "Unable to export results.",
        });
      }
    },
    [pushToast, resultsCommands],
  );

  const handleOpenHelpUrl = useCallback(
    async (label: string, url: string) => {
      try {
        await openUrl(url);
      } catch (error) {
        pushToast({
          tone: "error",
          title: `Could not open ${label}`,
          message: error instanceof Error ? error.message : `Unable to open ${label}.`,
        });
      }
    },
    [pushToast],
  );

  const isActiveTabRunning = activeTab ? runningTabIds.has(activeTab.id) : false;

  function handleCloseActiveTab() {
    return activeTabId
      ? closeTab(activeTabId, { nextActiveTabMode: "sequence" })
      : Promise.resolve(false);
  }

  function handleRunActiveQuery() {
    if (!activeTab) {
      return;
    }

    void runQuery(activeTab.query);
  }

  const handleCancelActiveQuery = useCallback(() => {
    if (!activeTab) {
      return;
    }

    void cancelQuery(activeTab.id);
  }, [activeTab, cancelQuery]);

  function handleSetEditorFontSize(fontSize: number) {
    handleUpdateSettings({
      editor: {
        fontSize,
      },
    });
  }

  function handleResetEditorFontSize() {
    handleSetEditorFontSize(DEFAULT_APP_SETTINGS.editor.fontSize);
  }

  function handleToggleWordWrap() {
    handleUpdateSettings({
      editor: {
        wordWrap: settings.editor.wordWrap === "on" ? "off" : "on",
      },
    });
  }

  function handleToggleMinimap() {
    handleUpdateSettings({
      editor: {
        minimap: !settings.editor.minimap,
      },
    });
  }

  function handleToggleLineNumbers() {
    handleUpdateSettings({
      editor: {
        lineNumbers: !settings.editor.lineNumbers,
      },
    });
  }

  async function handleOpenRecentFile(path: string) {
    const opened = await openFile(path);

    if (!opened) {
      handleTransformSettings((current) => removeRecentFile(current, path));
    }
  }

  async function handleOpenRecentProject(path: string) {
    const opened = await openProjectAtPath(path);

    if (!opened) {
      handleTransformSettings((current) => removeRecentProject(current, path));
    }
  }

  async function handleClearRecentFiles() {
    await saveSettingsPatch({ recentFiles: [] });
  }

  async function handleClearRecentProjects() {
    await saveSettingsPatch({ recentProjects: [] });
  }

  const commandContext: AppCommandContext = {
    activeTab,
    activeTabId,
    tabs,
    project: activeProject,
    recentFiles: settings.recentFiles,
    recentProjects: settings.recentProjects,
    settings,
    isQueryRunning: isActiveTabRunning,
    editor: editorCommands,
    results: resultsCommands,
    toolWindows: {
      projectFiles: {
        label: "Project Files",
        open: projectFilesOpen,
        side: projectFilesSide,
      },
      databaseSchemas: {
        label: "Database Schemas",
        open: databaseSchemasOpen,
        side: databaseSchemasSide,
      },
      searchResults: {
        label: "Search",
        open: searchResultsOpen,
        side: searchResultsSide,
      },
    },
    actions: {
      file: {
        newQueryTab: addTab,
        openFile: () => {
          void openFilePicker();
        },
        openFolder: () => {
          void openProject();
        },
        save: saveActiveTab,
        saveAs: saveActiveTabAs,
        saveAll: saveAllTabs,
        closeActiveTab: handleCloseActiveTab,
        exportSettings: handleExportSettings,
        exportActiveResults: handleExportActiveResults,
      },
      project: {
        close: closeProject,
        reload: refreshProject,
        openRecent: handleOpenRecentProject,
        clearRecent: handleClearRecentProjects,
      },
      recentFiles: {
        open: handleOpenRecentFile,
        clear: handleClearRecentFiles,
      },
      dialogs: {
        openConnections: () => setIsConnectionManagerOpen(true),
        openSettings: () => setIsSettingsOpen(true),
        openAbout: () => setIsAboutOpen(true),
        openKeyboardShortcuts: () => setIsKeyboardShortcutsOpen(true),
        closeApp: handleControlledClose,
      },
      run: {
        runActiveQuery: handleRunActiveQuery,
        cancelActiveQuery: handleCancelActiveQuery,
      },
      toolWindows: {
        toggle: toggleToolWindow,
        move: moveToolWindow,
      },
      appearance: {
        setFontSize: handleSetEditorFontSize,
        resetFontSize: handleResetEditorFontSize,
        toggleWordWrap: handleToggleWordWrap,
        toggleMinimap: handleToggleMinimap,
        toggleLineNumbers: handleToggleLineNumbers,
      },
      search: {
        openFindInFiles: handleOpenFindInFiles,
      },
      help: {
        openDocumentation: () => handleOpenHelpUrl("documentation", DOCUMENTATION_URL),
        openGettingStarted: () =>
          handleOpenHelpUrl("getting started", GETTING_STARTED_URL),
        openWhatsNew: () => handleOpenHelpUrl("what's new", WHATS_NEW_URL),
      },
    },
  };

  const appMenu = (
    <AppMenu
      open={isAppMenuOpen}
      onOpenChange={setIsAppMenuOpen}
      menuTabs={buildAppMenuModel(commandContext)}
      onSelectCommand={(commandId) => {
        void runAppCommand(commandId, commandContext);
      }}
    />
  );

  return (
    <>
      <div className="db-surface-app relative h-full overflow-hidden">
        <div className="flex h-full flex-col">
          <header className="db-header-bar relative z-10 flex h-10 shrink-0 items-center gap-3 border-b px-3 backdrop-blur-xl">
            {isAppMenuOpen ? (
              <div className="flex min-w-0 flex-1 items-center">
                {appMenu}
              </div>
            ) : (
              <>
                {appMenu}
                <span className="db-kicker text-xs font-semibold uppercase tracking-[0.28em]">
                  DBadger
                </span>
                <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
                  {activeConnection && (
                    <span className="db-text-secondary truncate text-xs">
                      {activeConnection.name}
                      <span className="db-text-subtle ml-1.5">
                        {databaseLabel(activeConnection.kind)}
                      </span>
                    </span>
                  )}
                  {dirtyFileTabs.length > 0 && (
                    <span className="rounded-full bg-[color:var(--db-accent-soft-bg)] px-2 py-0.5 text-[10px] font-semibold db-text-accent">
                      {dirtyFileTabs.length} unsaved
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="db-text-secondary rounded-lg px-2 py-1 text-xs transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
                  onClick={() => setIsSettingsOpen(true)}
                >
                  Settings
                </button>
                <button
                  type="button"
                  className="db-text-secondary rounded-lg px-2 py-1 text-xs transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-danger)]"
                  onClick={handleControlledClose}
                >
                  Close
                </button>
              </>
            )}
          </header>

          <div className="min-h-0 flex-1">
            {loadingConnections ? (
              <div className="db-frame flex h-full items-center justify-center border">
                <p className="db-text-muted text-sm">Loading connections…</p>
              </div>
            ) : (
              <div className="db-frame h-full overflow-hidden border">
                <ErrorBoundary>
                  <div className="flex h-full min-w-0">
                    <ToolWindowHost
                      side="left"
                      layout={settings.layout.toolWindows}
                      context={toolWindowContext}
                      onClose={closeToolWindow}
                      onSelect={setActiveToolWindow}
                      onWidthCommit={(id, side, width) => {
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
                      }}
                    />
                    <div className="min-h-0 min-w-0 flex-1">
                      <SplitPane
                        direction="vertical"
                        defaultRatio={settings.layout.editorResultsPaneRatio}
                        minPrimary={300}
                        minSecondary={220}
                        onRatioCommit={(editorResultsPaneRatio) => {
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
                        }}
                      >
                        <QueryTabs
                          tabs={tabs}
                          activeTabId={activeTabId}
                          connections={connections}
                          onSelectTab={setActiveTabId}
                          onAddTab={addTab}
                          onCloseTab={closeTab}
                          onUpdateTab={updateTab}
                          onRun={(query) => {
                            void runQuery(query);
                          }}
                          onCancel={handleCancelActiveQuery}
                          running={isActiveTabRunning}
                          editorSettings={settings.editor}
                          editorColorScheme={settings.appearance.editorColorScheme}
                          onEditorBridgeChange={setEditorCommands}
                          onLoadSchema={handleLoadSchema}
                        />
                        <ErrorBoundary>
                          <ResultsPanel
                            result={activeTab ? resultsByTab[activeTab.id]?.execution : undefined}
                            databaseKind={activeTab ? resultsByTab[activeTab.id]?.databaseKind : undefined}
                            error={activeTab ? errorsByTab[activeTab.id] : undefined}
                            running={isActiveTabRunning}
                            showColumnTypes={settings.results.showColumnTypes}
                            showRowNumbers={settings.results.showRowNumbers}
                            settings={settings}
                            onRememberDefaultOutputFormat={(databaseKind, format) =>
                              handleUpdateSettings({
                                results: {
                                  defaultOutputFormats: {
                                    [databaseKind]: format,
                                  },
                                },
                              })
                            }
                            onCancel={activeTab ? () => void cancelQuery(activeTab.id) : undefined}
                            onResultsBridgeChange={setResultsCommands}
                          />
                        </ErrorBoundary>
                      </SplitPane>
                    </div>
                    <ToolWindowHost
                      side="right"
                      layout={settings.layout.toolWindows}
                      context={toolWindowContext}
                      onClose={closeToolWindow}
                      onSelect={setActiveToolWindow}
                      onWidthCommit={(id, side, width) => {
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
                      }}
                    />
                  </div>
                </ErrorBoundary>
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
        onSave={saveSettings}
      />
      <KeyboardShortcutsDialog
        open={isKeyboardShortcutsOpen}
        sections={COMMAND_SHORTCUT_SECTIONS}
        onClose={() => setIsKeyboardShortcutsOpen(false)}
      />
      <AboutDialog
        open={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
      />
      <WindowCloseConfirmDialog
        open={windowCloseConfirmMode !== null}
        mode={windowCloseConfirmMode ?? "confirmClose"}
        dirtyFileCount={dirtyFileTabs.length}
        closing={closingWindow}
        onSave={() => {
          void handleWindowCloseSave();
        }}
        onDiscard={() => {
          void handleWindowCloseDiscard();
        }}
        onCancel={handleWindowCloseCancel}
      />
      <ToastViewport
        toasts={toasts}
        onDismiss={dismissToast}
        defaultSuccessDurationMs={settings.notifications.successToastDurationMs}
        defaultErrorDurationMs={settings.notifications.errorToastDurationMs}
      />
    </>
  );
}

function AboutDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) {
    return null;
  }

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div className="db-panel m-auto w-[min(520px,92vw)] rounded-[28px] border p-6 shadow-[var(--db-shadow-strong)]">
        <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
          About
        </p>
        <h2 className="db-text-primary mt-2 font-display text-2xl">
          DBadger
        </h2>
        <p className="db-text-secondary mt-3 text-sm leading-6">
          A local-first database workspace for query tabs, project files, and
          schema browsing.
        </p>
        <p className="db-text-muted mt-4 text-sm">
          Built with Tauri, React, and Monaco.
        </p>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            className="db-button-secondary"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function KeyboardShortcutsDialog({
  open,
  sections,
  onClose,
}: {
  open: boolean;
  sections: CommandShortcutSection[];
  onClose: () => void;
}) {
  if (!open) {
    return null;
  }

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div className="db-panel m-auto w-[min(680px,94vw)] rounded-[28px] border p-6 shadow-[var(--db-shadow-strong)]">
        <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
          Help
        </p>
        <h2 className="db-text-primary mt-2 font-display text-2xl">
          Keyboard Shortcuts
        </h2>
        <p className="db-text-secondary mt-3 text-sm leading-6">
          Menu command shortcuts currently available in DBadger.
        </p>
        <div className="mt-6 grid max-h-[60vh] gap-4 overflow-auto pr-1 md:grid-cols-2">
          {sections.map((section) => (
            <section
              key={section.id}
              className="db-panel-soft rounded-2xl border border-[color:var(--db-border-strong)] p-4"
            >
              <h3 className="db-text-primary text-sm font-semibold">{section.label}</h3>
              <div className="mt-3 space-y-2">
                {section.items.map((item) => (
                  <div
                    key={item.commandId}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="db-text-secondary min-w-0 truncate">
                      {item.label}
                    </span>
                    <kbd className="db-badge shrink-0 rounded-full px-2 py-1 text-[10px] uppercase tracking-[0.14em]">
                      {item.shortcut}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            className="db-button-secondary"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function WindowCloseConfirmDialog({
  open,
  mode,
  dirtyFileCount,
  closing,
  onSave,
  onDiscard,
  onCancel,
}: {
  open: boolean;
  mode: "confirmClose" | "unsavedChanges";
  dirtyFileCount: number;
  closing: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}) {
  if (!open) {
    return null;
  }

  const tabLabel = dirtyFileCount === 1 ? "file tab" : "file tabs";
  const verb = dirtyFileCount === 1 ? "has" : "have";
  const isUnsavedChangesMode = mode === "unsavedChanges";

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div className="db-panel m-auto w-[min(520px,92vw)] rounded-[28px] border p-6 shadow-[var(--db-shadow-strong)]">
        <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
          {isUnsavedChangesMode ? "Unsaved file tabs" : "Close window"}
        </p>
        <h2 className="db-text-primary mt-2 font-display text-2xl">
          Close DBadger?
        </h2>
        <p className="db-text-secondary mt-3 text-sm leading-6">
          {isUnsavedChangesMode
            ? `${dirtyFileCount} ${tabLabel} still ${verb} unsaved changes. Save them before closing, discard the changes, or cancel and stay in the workspace.`
            : dirtyFileCount > 0
              ? `${dirtyFileCount} ${tabLabel} still ${verb} unsaved changes and will be discarded when the window closes.`
              : "Close the current DBadger window and keep the current workspace state saved for the next launch."}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="db-button-secondary"
            disabled={closing}
            onClick={onCancel}
          >
            Cancel
          </button>
          {isUnsavedChangesMode ? (
            <>
              <button
                type="button"
                className="db-button-danger"
                disabled={closing}
                onClick={onDiscard}
              >
                Discard
              </button>
              <button
                type="button"
                className="db-button-primary"
                disabled={closing}
                onClick={onSave}
              >
                {closing ? "Saving…" : "Save"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="db-button-primary"
              disabled={closing}
              onClick={onDiscard}
            >
              {closing ? "Closing…" : "Close"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
