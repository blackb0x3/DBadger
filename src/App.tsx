import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useEffectEvent, useState } from "react";

import { AppMenu } from "./components/AppMenu";
import { ConnectionManager } from "./components/ConnectionManager";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { QueryTabs } from "./components/QueryTabs";
import { ResultsPanel } from "./components/ResultsPanel";
import { SchemaBrowser } from "./components/SchemaBrowser";
import { SettingsPanel } from "./components/SettingsPanel";
import { SplitPane } from "./components/SplitPane";
import { ToastViewport } from "./components/ToastViewport";
import { useAppSettings } from "./hooks/useAppSettings";
import { useConnections } from "./hooks/useConnections";
import { useProjectWorkspace } from "./hooks/useProjectWorkspace";
import { useQueryTabs } from "./hooks/useQueryTabs";
import { useToasts } from "./hooks/useToasts";
import { databaseLabel } from "./lib/query";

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
      <div className="relative h-full overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(242,179,111,0.09),transparent_22%),radial-gradient(circle_at_bottom_right,rgba(97,192,255,0.14),transparent_20%),#07101a]">
        <div className="flex h-full flex-col">
          <header className="flex h-10 shrink-0 items-center gap-3 border-b border-slate-900/90 bg-[#08111c]/95 px-3 backdrop-blur-xl">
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
            />
            <span className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-300/75">
              DBadger
            </span>
            <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
              {activeConnection && (
                <span className="truncate text-xs text-slate-400">
                  {activeConnection.name}
                  <span className="ml-1.5 text-slate-600">
                    {databaseLabel(activeConnection.kind)}
                  </span>
                </span>
              )}
              {dirtyFileTabs.length > 0 && (
                <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  {dirtyFileTabs.length} unsaved
                </span>
              )}
            </div>
            <button
              type="button"
              className="rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
              onClick={() => setIsSettingsOpen(true)}
            >
              Settings
            </button>
            <button
              type="button"
              className="rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-slate-800 hover:text-red-300"
              onClick={handleControlledClose}
            >
              Close
            </button>
          </header>

          <div className="min-h-0 flex-1">
            {loadingConnections ? (
              <div className="flex h-full items-center justify-center border border-slate-900 bg-[#09111a]">
                <p className="text-sm text-slate-500">Loading connections…</p>
              </div>
            ) : (
              <div className="h-full overflow-hidden border border-slate-900 bg-[#09111a] shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
                <ErrorBoundary>
                  <SplitPane
                    direction="horizontal"
                    defaultRatio={settings.layout.navigatorPaneRatio}
                    minPrimary={220}
                    minSecondary={520}
                    onRatioCommit={(navigatorPaneRatio) => {
                      if (
                        Math.abs(
                          settings.layout.navigatorPaneRatio - navigatorPaneRatio,
                        ) < 0.005
                      ) {
                        return;
                      }

                      handleUpdateSettings({
                        layout: { navigatorPaneRatio },
                      });
                    }}
                  >
                    <SchemaBrowser
                      project={activeProject}
                      projectTreeState={projectTreeState}
                      connections={connections}
                      activeConnectionId={activeConnectionId}
                      onActiveConnectionChange={setActiveConnectionId}
                      onOpenProject={openProject}
                      onCloseProject={closeProject}
                      onRefreshProject={refreshProject}
                      onToggleProjectNode={toggleProjectNode}
                      onOpenProjectFile={openFile}
                      onManageConnections={() => setIsConnectionManagerOpen(true)}
                      loadChildren={handleLoadSchema}
                    />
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
                  </SplitPane>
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
    <div className="fixed inset-0 z-50 flex bg-slate-950/80 backdrop-blur-sm">
      <div className="m-auto w-[min(520px,92vw)] rounded-[28px] border border-slate-800 bg-[#0c1321] p-6 shadow-[0_40px_120px_rgba(0,0,0,0.6)]">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-300/70">
          Unsaved file tabs
        </p>
        <h2 className="mt-2 font-display text-2xl text-slate-50">
          Close DBadger?
        </h2>
        <p className="mt-3 text-sm leading-6 text-slate-400">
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
