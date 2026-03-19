import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useEffectEvent, useState } from "react";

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
import { useProjectWorkspace } from "./hooks/useProjectWorkspace";
import { useQueryTabs } from "./hooks/useQueryTabs";
import { useToolWindowManager } from "./hooks/useToolWindowManager";
import { useToasts } from "./hooks/useToasts";
import { APP_THEME_ATTRIBUTE } from "./lib/appearance";
import { databaseLabel } from "./lib/query";
import {
  getToolWindowSide,
  type ToolWindowRenderContext,
} from "./lib/toolWindows";
import { ToolWindowHost } from "./components/ToolWindowHost";

function App() {
  const [isConnectionManagerOpen, setIsConnectionManagerOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isWindowCloseConfirmOpen, setIsWindowCloseConfirmOpen] = useState(false);
  const [closingWindow, setClosingWindow] = useState(false);

  const { toasts, pushToast, dismissToast, configureToasts } = useToasts();
  const {
    settings,
    savingSettings,
    loadSettings,
    applySettings,
    saveSettings,
    saveSettingsPatch,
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
    closeProject,
    refreshProject,
    toggleNode: toggleProjectNode,
    restoreProject,
  } = useProjectWorkspace(pushToast, {
    onProjectPathChange: (path) =>
      handleUpdateSettings({ activeProjectRootPath: path }),
    onExpandedPathsChange: (expandedPaths) =>
      handleUpdateSettings({ project: { expandedPaths } }),
    showHiddenFiles: settings.project.showHiddenFiles,
    fileFilterMode: settings.project.fileFilterMode,
    restoreExpandedFolders: settings.project.restoreExpandedFolders,
    savedExpandedPaths: settings.project.expandedPaths,
  });

  const isModalOpen = useCallback(
    () => isConnectionManagerOpen || isSettingsOpen || isWindowCloseConfirmOpen,
    [isConnectionManagerOpen, isSettingsOpen, isWindowCloseConfirmOpen],
  );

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
  );

  const handleToolWindowsChange = useCallback(
    (toolWindows: typeof settings.layout.toolWindows) => {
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
    closeToolWindow,
    moveToolWindow,
    setActiveToolWindow,
    commitToolWindowWidth,
  } = useToolWindowManager(settings.layout.toolWindows, handleToolWindowsChange);

  const projectFilesOpen =
    settings.layout.toolWindows.openIds.includes("projectFiles");
  const projectFilesSide =
    getToolWindowSide(settings.layout.toolWindows, "projectFiles") ?? "left";
  const databaseSchemasOpen =
    settings.layout.toolWindows.openIds.includes("databaseSchemas");
  const databaseSchemasSide =
    getToolWindowSide(settings.layout.toolWindows, "databaseSchemas") ?? "left";

  const toolWindowContext: ToolWindowRenderContext = {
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
    onOpenConnectionManager: () => setIsConnectionManagerOpen(true),
  };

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
      if (settingsResult.value.workspace.restoreSessionOnLaunch) {
        restoreScratchpadSession(settingsResult.value.workspace.scratchpadSession);
        if (settingsResult.value.activeProjectRootPath) {
          void restoreProject(settingsResult.value.activeProjectRootPath);
        }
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

      setIsWindowCloseConfirmOpen(false);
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

      setIsWindowCloseConfirmOpen(false);
      await finishWindowClose();
    } finally {
      setClosingWindow(false);
    }
  }

  function handleWindowCloseCancel() {
    if (closingWindow) {
      return;
    }

    setIsWindowCloseConfirmOpen(false);
  }

  async function requestControlledClose() {
    if (closingWindow) {
      return;
    }

    if (dirtyFileTabs.length === 0) {
      const preserved = await persistScratchpadsBeforeClose();

      if (!preserved) {
        return;
      }

      await finishWindowClose();
      return;
    }

    setIsWindowCloseConfirmOpen(true);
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

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isConnectionManagerOpen || isSettingsOpen) return;

      if (event.key.toLowerCase() !== "s" || !(event.ctrlKey || event.metaKey)) return;

      event.preventDefault();
      if (event.altKey) { handleSaveShortcut("saveAll"); return; }
      if (event.shiftKey) { handleSaveShortcut("saveAs"); return; }
      handleSaveShortcut("save");
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isConnectionManagerOpen, isSettingsOpen]);

  return (
    <>
      <div className="db-surface-app relative h-full overflow-hidden">
        <div className="flex h-full flex-col">
          <header className="db-header-bar relative z-10 flex h-10 shrink-0 items-center gap-3 border-b px-3 backdrop-blur-xl">
            <AppMenu
              onOpenFile={openFilePicker}
              onSave={saveActiveTab}
              onSaveAs={saveActiveTabAs}
              onSaveAll={saveAllTabs}
              onNewTab={addTab}
              onSettings={() => setIsSettingsOpen(true)}
              onClose={handleControlledClose}
              onRunQuery={() => {
                if (activeTab) {
                  runQuery(activeTab.query);
                }
              }}
              onCancelQuery={() => {
                if (activeTab) {
                  void cancelQuery(activeTab.id);
                }
              }}
              running={activeTab ? runningTabIds.has(activeTab.id) : false}
              projectFilesOpen={projectFilesOpen}
              projectFilesSide={projectFilesSide}
              onToggleProjectFiles={() => toggleToolWindow("projectFiles")}
              onMoveProjectFiles={(side) => moveToolWindow("projectFiles", side)}
              databaseSchemasOpen={databaseSchemasOpen}
              databaseSchemasSide={databaseSchemasSide}
              onToggleDatabaseSchemas={() => toggleToolWindow("databaseSchemas")}
              onMoveDatabaseSchemas={(side) =>
                moveToolWindow("databaseSchemas", side)
              }
            />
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
                        const currentWidth = dock.widths[id];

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
                          onRun={runQuery}
                          onCancel={() => activeTab && void cancelQuery(activeTab.id)}
                          running={activeTab ? runningTabIds.has(activeTab.id) : false}
                          editorSettings={settings.editor}
                          editorColorScheme={settings.appearance.editorColorScheme}
                        />
                        <ErrorBoundary>
                          <ResultsPanel
                            result={activeTab ? resultsByTab[activeTab.id]?.execution : undefined}
                            databaseKind={activeTab ? resultsByTab[activeTab.id]?.databaseKind : undefined}
                            error={activeTab ? errorsByTab[activeTab.id] : undefined}
                            running={activeTab ? runningTabIds.has(activeTab.id) : false}
                            showColumnTypes={settings.results.showColumnTypes}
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
                        const currentWidth = dock.widths[id];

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
      <WindowCloseConfirmDialog
        open={isWindowCloseConfirmOpen}
        dirtyFileCount={dirtyFileTabs.length}
        closing={closingWindow}
        onSave={handleWindowCloseSave}
        onDiscard={handleWindowCloseDiscard}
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

function WindowCloseConfirmDialog({
  open,
  dirtyFileCount,
  closing,
  onSave,
  onDiscard,
  onCancel,
}: {
  open: boolean;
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

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div className="db-panel m-auto w-[min(520px,92vw)] rounded-[28px] border p-6 shadow-[var(--db-shadow-strong)]">
        <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
          Unsaved file tabs
        </p>
        <h2 className="db-text-primary mt-2 font-display text-2xl">
          Close DBadger?
        </h2>
        <p className="db-text-secondary mt-3 text-sm leading-6">
          {dirtyFileCount} {tabLabel} still {verb} unsaved changes. Save them
          before closing, discard the changes, or cancel and stay in the
          workspace.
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
        </div>
      </div>
    </div>
  );
}

export default App;
