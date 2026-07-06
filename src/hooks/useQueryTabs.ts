import { useCallback, useRef, useState } from "react";
import type {
  AppSettings,
  AppToast,
  ConnectionConfig,
  EditorNavigationTarget,
  QueryHistoryEntry,
  StoredVariable,
} from "../types";
import { useTabLifecycle, type CloseTabOptions } from "./useTabLifecycle";
import { useFileOperations } from "./useFileOperations";
import { useQueryExecution } from "./useQueryExecution";

export function useQueryTabs(
  connections: ConnectionConfig[],
  activeConnectionId: string | undefined,
  projectRootPath: string | undefined,
  settings: AppSettings,
  pushToast: (toast: Omit<AppToast, "id">) => void,
  isModalOpen: boolean,
  callbacks?: {
    onFileOpened?: (file: { path: string; name: string }) => void;
    onFileSaved?: (file: { path: string; name: string }) => void;
    onQueryHistoryEntry?: (entry: QueryHistoryEntry) => void;
    onRequestNewTab?: () => void;
  },
  variables?: {
    appVariables: StoredVariable[];
    projectVariables: StoredVariable[];
    sessionVariables: StoredVariable[];
    onMissingParameters?: () => void;
  },
) {
  const [pendingEditorNavigationTarget, setPendingEditorNavigationTarget] =
    useState<EditorNavigationTarget | undefined>(undefined);
  const closeTabRequestRef = useRef<
    (tabId: string, options?: CloseTabOptions) => void
  >(() => undefined);
  const clearPendingEditorNavigationTarget = useCallback(() => {
    setPendingEditorNavigationTarget(undefined);
  }, []);
  const handleLifecycleCloseTabRequest = useCallback((
    tabId: string,
    options?: CloseTabOptions,
  ) => {
    closeTabRequestRef.current(tabId, options);
  }, []);
  const lifecycle = useTabLifecycle(
    connections,
    activeConnectionId,
    settings,
    isModalOpen,
    callbacks?.onRequestNewTab,
    handleLifecycleCloseTabRequest,
  );

  const fileOps = useFileOperations(
    lifecycle.tabs,
    lifecycle.activeTab,
    projectRootPath,
    activeConnectionId,
    settings,
    pushToast,
    lifecycle.setTabs,
    lifecycle.setActiveTabId,
    callbacks,
    setPendingEditorNavigationTarget,
  );

  const execution = useQueryExecution(
    lifecycle.workspaceTabs,
    connections,
    activeConnectionId,
    settings,
    pushToast,
    lifecycle.setWorkspaceTabs,
    callbacks?.onQueryHistoryEntry,
    variables,
  );
  const { closeTabWithConfirm } = fileOps;
  const { closeTab: closeLifecycleTab } = lifecycle;

  const closeTab = useCallback(async (
    tabId: string,
    options?: CloseTabOptions,
  ) => {
    return closeTabWithConfirm(tabId, (id) => closeLifecycleTab(id, options));
  }, [closeLifecycleTab, closeTabWithConfirm]);
  closeTabRequestRef.current = (tabId, options) => {
    void closeTab(tabId, options);
  };

  return {
    tabs: lifecycle.tabs,
    workspaceTabs: lifecycle.workspaceTabs,
    activeTab: lifecycle.activeTab,
    activeWorkspaceTab: lifecycle.activeWorkspaceTab,
    activeTabId: lifecycle.activeTabId,
    dirtyFileTabs: lifecycle.dirtyFileTabs,
    setActiveTabId: lifecycle.setActiveTabId,
    isActiveTabRunning:
      lifecycle.activeWorkspaceTab?.execution.status === "running",
    addTab: lifecycle.addTab,
    closeTab,
    updateTab: lifecycle.updateTab,
    updateTabResultsUi: lifecycle.updateTabResultsUi,
    pendingEditorNavigationTarget,
    clearPendingEditorNavigationTarget,
    openFile: fileOps.openFile,
    openFilePicker: fileOps.openFilePicker,
    saveActiveTab: fileOps.saveActiveTab,
    saveActiveTabAs: fileOps.saveActiveTabAs,
    saveAllTabs: fileOps.saveAllTabs,
    saveDirtyFileTabs: fileOps.saveDirtyFileTabs,
    reconcileRenamedProjectEntry: fileOps.reconcileRenamedProjectEntry,
    prepareProjectEntryDelete: fileOps.prepareProjectEntryDelete,
    runQuery: execution.runQuery,
    cancelQuery: execution.cancelQuery,
    restoreScratchpadSession: lifecycle.restoreScratchpadSession,
    getScratchpadSession: lifecycle.getScratchpadSession,
  };
}
