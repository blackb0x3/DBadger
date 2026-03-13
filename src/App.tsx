import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useEffectEvent, useState } from "react";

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

  const { toasts, pushToast, dismissToast } = useToasts();
  const {
    settings,
    savingSettings,
    loadSettings,
    applySettings,
    handleUpdateSettings,
    handleResetSettings,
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
  } = useProjectWorkspace(pushToast, (path) =>
    handleUpdateSettings({ activeProjectRootPath: path }),
  );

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
      if (settingsResult.value.activeProjectRootPath) {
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
    if (activeConnectionId && !connections.some((c) => c.id === activeConnectionId)) {
      setActiveConnectionId(connections[0]?.id);
    }
  }, [activeConnectionId, connections, setActiveConnectionId]);

  async function finishWindowClose() {
    setClosingWindow(true);

    try {
      await getCurrentWindow().destroy();
    } finally {
      setClosingWindow(false);
    }
  }

  async function handleWindowCloseSave() {
    setClosingWindow(true);

    try {
      const saved = await saveDirtyFileTabs();

      if (!saved) {
        return;
      }

      setIsWindowCloseConfirmOpen(false);
      await finishWindowClose();
    } finally {
      setClosingWindow(false);
    }
  }

  async function handleWindowCloseDiscard() {
    setIsWindowCloseConfirmOpen(false);
    await finishWindowClose();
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

  return (
    <>
      <div className="relative h-full overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(242,179,111,0.09),transparent_22%),radial-gradient(circle_at_bottom_right,rgba(97,192,255,0.14),transparent_20%),#07101a]">
        <div className="flex h-full flex-col">
          <header className="border-b border-slate-900/90 bg-[#08111c]/95 px-6 py-4 backdrop-blur-xl">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-start gap-4">
                <AppLogoMark />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-300/75">
                      DBadger
                    </p>
                    <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-200">
                      Local-only workspace
                    </span>
                  </div>
                  <h1 className="mt-2 font-display text-3xl text-slate-50">
                    Query workbench
                  </h1>
                  <p className="mt-2 max-w-2xl text-sm text-slate-400">
                    Local-first SQL, graph, and document tooling with a lazy navigator,
                    Monaco tabs, and Tauri-backed execution.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 xl:justify-end">
                <HeaderPill
                  label="Connections"
                  value={String(connections.length)}
                  detail="Manage them from Navigator"
                />
                <HeaderPill
                  label="Focus"
                  value={activeConnection?.name || "Scratch tab"}
                  detail={activeConnection ? databaseLabel(activeConnection.kind) : "No connection"}
                />
                <HeaderPill
                  label="Unsaved files"
                  value={String(dirtyFileTabs.length)}
                  detail={dirtyFileTabs.length > 0 ? "Close prompts will protect them" : "All file tabs are saved"}
                />
                <button
                  type="button"
                  className="db-button-danger"
                  onClick={handleControlledClose}
                >
                  Close DBadger
                </button>
                <button
                  type="button"
                  className="db-button-secondary"
                  onClick={() => setIsSettingsOpen(true)}
                >
                  Settings
                </button>
              </div>
            </div>
          </header>

          <div className="min-h-0 flex-1 p-4">
            {loadingConnections ? (
              <div className="flex h-full items-center justify-center rounded-[32px] border border-slate-900 bg-[#09111a]">
                <p className="text-sm text-slate-500">Loading connections…</p>
              </div>
            ) : (
              <div className="h-full overflow-hidden rounded-[32px] border border-slate-900 bg-[#09111a] shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
                <ErrorBoundary>
                  <SplitPane direction="horizontal" defaultRatio={0.28} minPrimary={260} minSecondary={520}>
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
                    <SplitPane direction="vertical" defaultRatio={0.56} minPrimary={300} minSecondary={220}>
                      <QueryTabs
                        tabs={tabs}
                        activeTabId={activeTabId}
                        connections={connections}
                        onSelectTab={setActiveTabId}
                        onAddTab={addTab}
                        onCloseTab={closeTab}
                        onUpdateTab={updateTab}
                        onOpenFile={openFilePicker}
                        onSave={saveActiveTab}
                        onSaveAs={saveActiveTabAs}
                        onSaveAll={saveAllTabs}
                        onRun={runQuery}
                        onCancel={() => activeTab && void cancelQuery(activeTab.id)}
                        running={activeTab ? runningTabIds.has(activeTab.id) : false}
                        editorWordWrap={settings.editorWordWrap}
                        shortcutsEnabled={!isConnectionManagerOpen && !isSettingsOpen}
                      />
                      <ErrorBoundary>
                        <ResultsPanel
                          result={activeTab ? resultsByTab[activeTab.id] : undefined}
                          error={activeTab ? errorsByTab[activeTab.id] : undefined}
                          running={activeTab ? runningTabIds.has(activeTab.id) : false}
                          showColumnTypes={settings.showColumnTypes}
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
        onUpdate={handleUpdateSettings}
        onReset={handleResetSettings}
      />
      <WindowCloseConfirmDialog
        open={isWindowCloseConfirmOpen}
        dirtyFileCount={dirtyFileTabs.length}
        closing={closingWindow}
        onSave={handleWindowCloseSave}
        onDiscard={handleWindowCloseDiscard}
        onCancel={handleWindowCloseCancel}
      />
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

function AppLogoMark() {
  return (
    <div className="relative mt-1 flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-amber-300/20 bg-[linear-gradient(145deg,rgba(242,179,111,0.2),rgba(94,184,255,0.12))] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.18),transparent_45%)]" />
      <div className="absolute -right-3 -top-3 h-8 w-8 rounded-full bg-sky-300/20 blur-xl" />
      <div className="absolute -bottom-4 -left-3 h-9 w-9 rounded-full bg-amber-300/25 blur-xl" />
      <div className="relative flex items-end gap-1">
        <span className="h-5 w-2 rounded-full bg-sky-200/80" />
        <span className="h-8 w-2 rounded-full bg-amber-200/90" />
        <span className="h-11 w-2 rounded-full bg-slate-50" />
      </div>
    </div>
  );
}

function HeaderPill({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="min-w-[150px] rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
        {label}
      </div>
      <div className="mt-1 truncate text-sm font-medium text-slate-100">{value}</div>
      <div className="mt-1 truncate text-xs text-slate-400">{detail}</div>
    </div>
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
          {dirtyFileCount} file tab{dirtyFileCount === 1 ? "" : "s"} still have
          unsaved changes. Save them before closing, discard the changes, or
          cancel and stay in the workspace.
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
