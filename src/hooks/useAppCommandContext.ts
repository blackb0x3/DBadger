import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useMemo } from "react";

import type {
  AppCommandContext,
  EditorCommandBridge,
  ResultsCommandBridge,
} from "../lib/commands/types";
import {
  DEFAULT_APP_SETTINGS,
  exportAppSettings,
} from "../lib/settings";
import { getToolWindowSide, isToolWindowFloating } from "../lib/toolWindows";
import type {
  AppSettings,
  AppToast,
  QueryTab,
  ResultExportFileFormat,
  ToolWindowId,
  ToolWindowSide,
  WorkspaceProject,
} from "../types";

interface UseAppCommandContextOptions {
  activeTab?: QueryTab;
  activeTabId?: string;
  tabs: QueryTab[];
  project?: WorkspaceProject;
  settings: AppSettings;
  isQueryRunning: boolean;
  editorCommands: EditorCommandBridge | null;
  resultsCommands: ResultsCommandBridge | null;
  addTab: () => void;
  openFilePicker: () => Promise<boolean | void>;
  openProject: () => Promise<boolean | void>;
  closeProject: () => void;
  refreshProject: () => void;
  closeTab: (tabId: string, options?: { nextActiveTabMode?: "sequence" }) => Promise<boolean>;
  saveActiveTab: () => Promise<boolean>;
  saveActiveTabAs: () => Promise<boolean>;
  saveAllTabs: () => Promise<number>;
  openFile: (path: string) => Promise<boolean>;
  openProjectAtPath: (path: string) => Promise<boolean>;
  updatePreferences: (transform: (current: AppSettings) => AppSettings) => void;
  removeRecentFile: (path: string) => void;
  removeRecentProject: (path: string) => void;
  clearRecentFiles: () => Promise<boolean>;
  clearRecentProjects: () => Promise<boolean>;
  setIsConnectionManagerOpen: (open: boolean) => void;
  setIsSettingsOpen: (open: boolean) => void;
  setIsAboutOpen: (open: boolean) => void;
  setIsKeyboardShortcutsOpen: (open: boolean) => void;
  closeApp: () => void;
  runQuery: (tabId: string, query: string) => Promise<void>;
  cancelQuery: (tabId: string) => Promise<void>;
  toggleToolWindow: (id: ToolWindowId) => void;
  moveToolWindow: (id: ToolWindowId, side: ToolWindowSide) => void;
  openFindInFiles: () => void;
  pushToast: (toast: Omit<AppToast, "id">) => void;
}

const DOCUMENTATION_URL = "https://github.com/blackb0x3/DBadger#readme";
const GETTING_STARTED_URL = "https://github.com/blackb0x3/DBadger/blob/main/README.md";
const WHATS_NEW_URL = "https://github.com/blackb0x3/DBadger/releases";

export function useAppCommandContext({
  activeTab,
  activeTabId,
  tabs,
  project,
  settings,
  isQueryRunning,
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
  updatePreferences,
  removeRecentFile,
  removeRecentProject,
  clearRecentFiles,
  clearRecentProjects,
  setIsConnectionManagerOpen,
  setIsSettingsOpen,
  setIsAboutOpen,
  setIsKeyboardShortcutsOpen,
  closeApp,
  runQuery,
  cancelQuery,
  toggleToolWindow,
  moveToolWindow,
  openFindInFiles,
  pushToast,
}: UseAppCommandContextOptions) {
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
    async (format: ResultExportFileFormat) => {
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

  const handleCloseActiveTab = useCallback(() => {
    return activeTabId
      ? closeTab(activeTabId, { nextActiveTabMode: "sequence" })
      : Promise.resolve(false);
  }, [activeTabId, closeTab]);

  const handleRunActiveQuery = useCallback(() => {
    if (!activeTab?.connectionId || isQueryRunning) {
      return;
    }

    void runQuery(activeTab.id, activeTab.query);
  }, [activeTab, isQueryRunning, runQuery]);

  const handleCancelActiveQuery = useCallback(() => {
    if (!activeTab) {
      return;
    }

    void cancelQuery(activeTab.id);
  }, [activeTab, cancelQuery]);

  const handleSetEditorFontSize = useCallback((fontSize: number) => {
    updatePreferences((current) => ({
      ...current,
      editor: {
        ...current.editor,
        fontSize,
      },
    }));
  }, [updatePreferences]);

  const handleResetEditorFontSize = useCallback(() => {
    handleSetEditorFontSize(DEFAULT_APP_SETTINGS.editor.fontSize);
  }, [handleSetEditorFontSize]);

  const handleToggleWordWrap = useCallback(() => {
    updatePreferences((current) => ({
      ...current,
      editor: {
        ...current.editor,
        wordWrap: settings.editor.wordWrap === "on" ? "off" : "on",
      },
    }));
  }, [settings.editor.wordWrap, updatePreferences]);

  const handleToggleMinimap = useCallback(() => {
    updatePreferences((current) => ({
      ...current,
      editor: {
        ...current.editor,
        minimap: !settings.editor.minimap,
      },
    }));
  }, [settings.editor.minimap, updatePreferences]);

  const handleToggleLineNumbers = useCallback(() => {
    updatePreferences((current) => ({
      ...current,
      editor: {
        ...current.editor,
        lineNumbers: !settings.editor.lineNumbers,
      },
    }));
  }, [settings.editor.lineNumbers, updatePreferences]);

  const handleOpenRecentFile = useCallback(async (path: string) => {
    const opened = await openFile(path);

    if (!opened) {
      removeRecentFile(path);
    }
  }, [openFile, removeRecentFile]);

  const handleOpenRecentProject = useCallback(async (path: string) => {
    const opened = await openProjectAtPath(path);

    if (!opened) {
      removeRecentProject(path);
    }
  }, [openProjectAtPath, removeRecentProject]);

  const handleClearRecentFiles = useCallback(async () => {
    await clearRecentFiles();
  }, [clearRecentFiles]);

  const handleClearRecentProjects = useCallback(async () => {
    await clearRecentProjects();
  }, [clearRecentProjects]);

  return useMemo<AppCommandContext>(() => ({
    activeTab,
    activeTabId,
    tabs,
    project,
    recentFiles: settings.recentFiles,
    recentProjects: settings.recentProjects,
    settings,
    isQueryRunning,
    canRunQuery: Boolean(activeTab?.connectionId) && !isQueryRunning,
    editor: editorCommands,
    results: resultsCommands,
    toolWindows: {
      projectFiles: {
        label: "Project Files",
        open: settings.layout.toolWindows.openIds.includes("projectFiles"),
        side: getToolWindowSide(settings.layout.toolWindows, "projectFiles") ?? "left",
        floating: isToolWindowFloating(settings.layout.toolWindows, "projectFiles"),
      },
      databaseSchemas: {
        label: "Database Schemas",
        open: settings.layout.toolWindows.openIds.includes("databaseSchemas"),
        side: getToolWindowSide(settings.layout.toolWindows, "databaseSchemas") ?? "left",
        floating: isToolWindowFloating(settings.layout.toolWindows, "databaseSchemas"),
      },
      searchResults: {
        label: "Find + Replace",
        open: settings.layout.toolWindows.openIds.includes("searchResults"),
        side: getToolWindowSide(settings.layout.toolWindows, "searchResults") ?? "left",
        floating: isToolWindowFloating(settings.layout.toolWindows, "searchResults"),
      },
      queryHistory: {
        label: "Query History",
        open: settings.layout.toolWindows.openIds.includes("queryHistory"),
        side: getToolWindowSide(settings.layout.toolWindows, "queryHistory") ?? "right",
        floating: isToolWindowFloating(settings.layout.toolWindows, "queryHistory"),
      },
      snippets: {
        label: "Snippets",
        open: settings.layout.toolWindows.openIds.includes("snippets"),
        side: getToolWindowSide(settings.layout.toolWindows, "snippets") ?? "right",
        floating: isToolWindowFloating(settings.layout.toolWindows, "snippets"),
      },
      diagnosticsLogs: {
        label: "Diagnostics Logs",
        open: settings.layout.toolWindows.openIds.includes("diagnosticsLogs"),
        side: getToolWindowSide(settings.layout.toolWindows, "diagnosticsLogs") ?? "right",
        floating: isToolWindowFloating(settings.layout.toolWindows, "diagnosticsLogs"),
      },
      storedVariables: {
        label: "Stored Variables",
        open: settings.layout.toolWindows.openIds.includes("storedVariables"),
        side: getToolWindowSide(settings.layout.toolWindows, "storedVariables") ?? "right",
        floating: isToolWindowFloating(settings.layout.toolWindows, "storedVariables"),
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
        closeApp,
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
        openFindInFiles,
      },
      help: {
        openDocumentation: () => handleOpenHelpUrl("documentation", DOCUMENTATION_URL),
        openGettingStarted: () =>
          handleOpenHelpUrl("getting started", GETTING_STARTED_URL),
        openWhatsNew: () => handleOpenHelpUrl("what's new", WHATS_NEW_URL),
      },
    },
  }), [
    activeTab,
    activeTabId,
    addTab,
    closeApp,
    closeProject,
    editorCommands,
    handleCancelActiveQuery,
    handleClearRecentFiles,
    handleClearRecentProjects,
    handleCloseActiveTab,
    handleExportActiveResults,
    handleExportSettings,
    handleOpenHelpUrl,
    handleOpenRecentFile,
    handleOpenRecentProject,
    handleResetEditorFontSize,
    handleRunActiveQuery,
    handleSetEditorFontSize,
    handleToggleLineNumbers,
    handleToggleMinimap,
    handleToggleWordWrap,
    isQueryRunning,
    moveToolWindow,
    openFilePicker,
    openFindInFiles,
    openProject,
    project,
    refreshProject,
    resultsCommands,
    saveActiveTab,
    saveActiveTabAs,
    saveAllTabs,
    setIsAboutOpen,
    setIsConnectionManagerOpen,
    setIsKeyboardShortcutsOpen,
    setIsSettingsOpen,
    settings,
    tabs,
    toggleToolWindow,
  ]);
}
