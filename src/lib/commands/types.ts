import type {
  AppSettings,
  QueryTab,
  RecentFileEntry,
  RecentProjectEntry,
  ResultExportFileFormat,
  ToolWindowId,
  ToolWindowSide,
  WorkspaceProject,
} from "../../types";

export type MenuTabId = "file" | "edit" | "view" | "run" | "help";

export interface EditorCommandBridge {
  hasSelection: () => boolean;
  undo: () => void;
  redo: () => void;
  cut: () => void;
  copy: () => void;
  paste: () => void;
  deleteSelection: () => void;
  selectAll: () => void;
  find: () => void;
  replace: () => void;
  runSelectionOrQuery: () => void;
}

export interface ResultsCommandBridge {
  canExport: (format: ResultExportFileFormat) => boolean;
  getActiveResultLabel: () => string | undefined;
  export: (format: ResultExportFileFormat) => Promise<string | undefined>;
}

export interface ToolWindowCommandState {
  label: string;
  open: boolean;
  side: ToolWindowSide;
  floating: boolean;
}

export interface AppCommandContext {
  activeTab?: QueryTab;
  activeTabId?: string;
  tabs: QueryTab[];
  project?: WorkspaceProject;
  recentFiles: RecentFileEntry[];
  recentProjects: RecentProjectEntry[];
  settings: AppSettings;
  isQueryRunning: boolean;
  canRunQuery: boolean;
  editor: EditorCommandBridge | null;
  results: ResultsCommandBridge | null;
  toolWindows: Record<ToolWindowId, ToolWindowCommandState>;
  actions: {
    file: {
      newQueryTab: () => void;
      openFile: () => void;
      openFolder: () => void;
      save: () => Promise<boolean>;
      saveAs: () => Promise<boolean>;
      saveAll: () => Promise<number>;
      closeActiveTab: () => Promise<boolean>;
      exportSettings: () => Promise<void>;
      exportActiveResults: (format: ResultExportFileFormat) => Promise<void>;
    };
    project: {
      close: () => void;
      reload: () => void;
      openRecent: (path: string) => Promise<void>;
      clearRecent: () => Promise<void>;
    };
    recentFiles: {
      open: (path: string) => Promise<void>;
      clear: () => Promise<void>;
    };
    dialogs: {
      openConnections: () => void;
      openSettings: () => void;
      openAbout: () => void;
      openKeyboardShortcuts: () => void;
      closeApp: () => void;
    };
    run: {
      runActiveQuery: () => void;
      cancelActiveQuery: () => void;
    };
    toolWindows: {
      toggle: (id: ToolWindowId) => void;
      move: (id: ToolWindowId, side: ToolWindowSide) => void;
    };
    appearance: {
      setFontSize: (fontSize: number) => void;
      resetFontSize: () => void;
      toggleWordWrap: () => void;
      toggleMinimap: () => void;
      toggleLineNumbers: () => void;
    };
    search: {
      openFindInFiles: () => void;
    };
    help: {
      openDocumentation: () => Promise<void> | void;
      openGettingStarted: () => Promise<void> | void;
      openWhatsNew: () => Promise<void> | void;
    };
  };
}

export interface AppCommandDefinition {
  id: string;
  label: string;
  shortcut?: string;
  isEnabled?: (context: AppCommandContext) => boolean;
  isChecked?: (context: AppCommandContext) => boolean;
  run: (context: AppCommandContext) => Promise<void> | void;
}

export interface MenuActionEntry {
  kind: "action";
  id: string;
  commandId: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
}

export interface MenuSubmenuEntry {
  kind: "submenu";
  id: string;
  label: string;
  disabled?: boolean;
  children: MenuSection[];
}

export type MenuEntry = MenuActionEntry | MenuSubmenuEntry;

export interface MenuSection {
  title?: string;
  items: MenuEntry[];
}

export interface MenuTabDefinition {
  id: MenuTabId;
  label: string;
  sections: MenuSection[];
}

export interface CommandShortcutEntry {
  commandId: string;
  label: string;
  shortcut: string;
}

export interface CommandShortcutSection {
  id: MenuTabId;
  label: string;
  items: CommandShortcutEntry[];
}
