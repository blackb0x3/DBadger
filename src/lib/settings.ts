import {
  BaseDirectory,
  exists,
  mkdir,
  readTextFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";

import {
  isAppColorScheme,
  isEditorColorScheme,
} from "./appearance";
import {
  createDefaultToolWindowLayout,
  migrateLegacyNavigatorPaneRatio,
  normalizeToolWindowLayoutState,
} from "./toolWindows";
import type {
  AppSettings,
  AppSettingsPath,
  AppColorScheme,
  DefaultNewTabConnectionMode,
  DatabaseKind,
  EditorColorScheme,
  EditorWordWrapMode,
  ProjectFileFilterMode,
  QueryResultOutputFormat,
  ResultsInitialActivePane,
  ScratchpadSession,
  ScratchpadTabSnapshot,
  StoredAppSettings,
  TabSwitchingMode,
  ToolWindowLayoutState,
} from "../types";

const STORAGE_DIR = "dbadger";
const SETTINGS_FILE = `${STORAGE_DIR}/settings.json`;

const DEFAULT_RESULT_OUTPUT_FORMATS: Record<DatabaseKind, QueryResultOutputFormat> = {
  postgresql: "table",
  sqlite: "table",
  mongodb: "json",
  neo4j: "graph",
  azuresql: "table",
};

interface LegacyFlatAppSettings {
  tabSwitchingMode?: string;
  editorWordWrap?: string;
  showColumnTypes?: unknown;
  queryRowLimit?: unknown;
  defaultResultFormats?: Partial<Record<DatabaseKind, unknown>>;
  navigatorPaneRatio?: unknown;
  activeProjectRootPath?: string;
}

export interface AppSettingsPatch {
  workspace?: Partial<AppSettings["workspace"]>;
  editor?: Partial<AppSettings["editor"]>;
  results?: {
    showColumnTypes?: AppSettings["results"]["showColumnTypes"];
    rowLimit?: AppSettings["results"]["rowLimit"];
    initialActivePane?: AppSettings["results"]["initialActivePane"];
    rememberLastOutputFormat?: AppSettings["results"]["rememberLastOutputFormat"];
    defaultOutputFormats?: Partial<Record<DatabaseKind, QueryResultOutputFormat>>;
  };
  layout?: {
    toolWindows?: ToolWindowLayoutState;
    editorResultsPaneRatio?: AppSettings["layout"]["editorResultsPaneRatio"];
  };
  notifications?: Partial<AppSettings["notifications"]>;
  appearance?: Partial<AppSettings["appearance"]>;
  project?: Partial<AppSettings["project"]>;
  activeProjectRootPath?: string;
}

interface AppSettingsInput {
  workspace?: Partial<AppSettings["workspace"]>;
  editor?: Partial<AppSettings["editor"]>;
  results?: {
    showColumnTypes?: AppSettings["results"]["showColumnTypes"];
    rowLimit?: AppSettings["results"]["rowLimit"];
    initialActivePane?: AppSettings["results"]["initialActivePane"];
    rememberLastOutputFormat?: AppSettings["results"]["rememberLastOutputFormat"];
    defaultOutputFormats?: Partial<Record<DatabaseKind, QueryResultOutputFormat>>;
  };
  layout?: {
    toolWindows?: unknown;
    editorResultsPaneRatio?: unknown;
    navigatorPaneRatio?: unknown;
  };
  notifications?: Partial<AppSettings["notifications"]>;
  appearance?: Partial<AppSettings["appearance"]>;
  project?: Partial<AppSettings["project"]>;
  activeProjectRootPath?: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  workspace: {
    tabSwitchingMode: "cycle",
    scratchpadSession: {
      tabs: [],
    },
    restoreSessionOnLaunch: true,
    rememberActiveConnection: false,
    defaultNewTabConnectionMode: "active",
    activeConnectionId: undefined,
  },
  editor: {
    wordWrap: "off",
    fontSize: 14,
    lineHeight: 22,
    minimap: false,
    fontLigatures: true,
  },
  results: {
    showColumnTypes: true,
    rowLimit: 1000,
    initialActivePane: "firstResult",
    rememberLastOutputFormat: false,
    defaultOutputFormats: { ...DEFAULT_RESULT_OUTPUT_FORMATS },
  },
  layout: {
    toolWindows: createDefaultToolWindowLayout(),
    editorResultsPaneRatio: 0.56,
  },
  notifications: {
    maxVisibleToasts: 5,
    successToastDurationMs: 4200,
    errorToastDurationMs: 7000,
  },
  appearance: {
    appColorScheme: "dbadger-dark",
    editorColorScheme: "dbadger-dark",
  },
  project: {
    showHiddenFiles: true,
    fileFilterMode: "all",
    restoreExpandedFolders: false,
    expandedPaths: [],
  },
  activeProjectRootPath: undefined,
};

const EMPTY_STORE: StoredAppSettings = {
  version: 3,
  settings: DEFAULT_APP_SETTINGS,
};

export async function loadAppSettings(): Promise<AppSettings> {
  await ensureStorageDir();
  const hasSettingsFile = await exists(SETTINGS_FILE, {
    baseDir: BaseDirectory.AppConfig,
  });

  if (!hasSettingsFile) {
    await writeTextFile(SETTINGS_FILE, JSON.stringify(EMPTY_STORE, null, 2), {
      baseDir: BaseDirectory.AppConfig,
    });
    return DEFAULT_APP_SETTINGS;
  }

  const raw = await readTextFile(SETTINGS_FILE, {
    baseDir: BaseDirectory.AppConfig,
  });
  const parsed: unknown = JSON.parse(raw);
  return normalizeStoredSettings(parsed);
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  await ensureStorageDir();
  const payload: StoredAppSettings = {
    version: 3,
    settings,
  };

  await writeTextFile(SETTINGS_FILE, JSON.stringify(payload, null, 2), {
    baseDir: BaseDirectory.AppConfig,
  });
}

export function applyAppSettingsPatch(
  current: AppSettings,
  patch: AppSettingsPatch,
): AppSettings {
  const next: AppSettings = {
    workspace: {
      ...current.workspace,
      ...patch.workspace,
    },
    editor: {
      ...current.editor,
      ...patch.editor,
    },
    results: {
      ...current.results,
      ...patch.results,
      defaultOutputFormats: {
        ...current.results.defaultOutputFormats,
        ...patch.results?.defaultOutputFormats,
      },
    },
    layout: {
      ...current.layout,
      ...patch.layout,
    },
    notifications: {
      ...current.notifications,
      ...patch.notifications,
    },
    appearance: {
      ...current.appearance,
      ...patch.appearance,
    },
    project: {
      ...current.project,
      ...patch.project,
      expandedPaths: patch.project?.expandedPaths ?? current.project.expandedPaths,
    },
    activeProjectRootPath:
      "activeProjectRootPath" in patch
        ? patch.activeProjectRootPath
        : current.activeProjectRootPath,
  };

  return normalizeAppSettings(next);
}

export function makeResetAppSettings(context?: {
  activeProjectRootPath?: string;
  activeConnectionId?: string;
  expandedPaths?: string[];
}): AppSettings {
  return {
    ...DEFAULT_APP_SETTINGS,
    workspace: {
      ...DEFAULT_APP_SETTINGS.workspace,
      activeConnectionId: context?.activeConnectionId,
    },
    editor: { ...DEFAULT_APP_SETTINGS.editor },
    results: {
      ...DEFAULT_APP_SETTINGS.results,
      defaultOutputFormats: { ...DEFAULT_APP_SETTINGS.results.defaultOutputFormats },
    },
    layout: {
      ...DEFAULT_APP_SETTINGS.layout,
      toolWindows: createDefaultToolWindowLayout(),
    },
    notifications: { ...DEFAULT_APP_SETTINGS.notifications },
    appearance: { ...DEFAULT_APP_SETTINGS.appearance },
    project: {
      ...DEFAULT_APP_SETTINGS.project,
      expandedPaths: [...(context?.expandedPaths ?? [])],
    },
    activeProjectRootPath: context?.activeProjectRootPath,
  };
}

export function getAppSettingValue(
  settings: AppSettings,
  path: AppSettingsPath,
): boolean | number | string {
  switch (path) {
    case "workspace.tabSwitchingMode":
      return settings.workspace.tabSwitchingMode;
    case "workspace.restoreSessionOnLaunch":
      return settings.workspace.restoreSessionOnLaunch;
    case "workspace.rememberActiveConnection":
      return settings.workspace.rememberActiveConnection;
    case "workspace.defaultNewTabConnectionMode":
      return settings.workspace.defaultNewTabConnectionMode;
    case "editor.wordWrap":
      return settings.editor.wordWrap;
    case "editor.fontSize":
      return settings.editor.fontSize;
    case "editor.lineHeight":
      return settings.editor.lineHeight;
    case "editor.minimap":
      return settings.editor.minimap;
    case "editor.fontLigatures":
      return settings.editor.fontLigatures;
    case "results.showColumnTypes":
      return settings.results.showColumnTypes;
    case "results.rowLimit":
      return settings.results.rowLimit;
    case "results.initialActivePane":
      return settings.results.initialActivePane;
    case "results.rememberLastOutputFormat":
      return settings.results.rememberLastOutputFormat;
    case "results.defaultOutputFormats.postgresql":
      return settings.results.defaultOutputFormats.postgresql;
    case "results.defaultOutputFormats.sqlite":
      return settings.results.defaultOutputFormats.sqlite;
    case "results.defaultOutputFormats.mongodb":
      return settings.results.defaultOutputFormats.mongodb;
    case "results.defaultOutputFormats.neo4j":
      return settings.results.defaultOutputFormats.neo4j;
    case "results.defaultOutputFormats.azuresql":
      return settings.results.defaultOutputFormats.azuresql;
    case "layout.editorResultsPaneRatio":
      return settings.layout.editorResultsPaneRatio;
    case "notifications.maxVisibleToasts":
      return settings.notifications.maxVisibleToasts;
    case "notifications.successToastDurationMs":
      return settings.notifications.successToastDurationMs;
    case "notifications.errorToastDurationMs":
      return settings.notifications.errorToastDurationMs;
    case "appearance.appColorScheme":
      return settings.appearance.appColorScheme;
    case "appearance.editorColorScheme":
      return settings.appearance.editorColorScheme;
    case "project.showHiddenFiles":
      return settings.project.showHiddenFiles;
    case "project.fileFilterMode":
      return settings.project.fileFilterMode;
    case "project.restoreExpandedFolders":
      return settings.project.restoreExpandedFolders;
  }
}

export function setAppSettingValue(
  settings: AppSettings,
  path: AppSettingsPath,
  value: boolean | number | string,
): AppSettings {
  switch (path) {
    case "workspace.tabSwitchingMode":
      return {
        ...settings,
        workspace: {
          ...settings.workspace,
          tabSwitchingMode: normalizeTabSwitchingMode(String(value)),
        },
      };
    case "workspace.restoreSessionOnLaunch":
      return {
        ...settings,
        workspace: {
          ...settings.workspace,
          restoreSessionOnLaunch: Boolean(value),
        },
      };
    case "workspace.rememberActiveConnection":
      return {
        ...settings,
        workspace: {
          ...settings.workspace,
          rememberActiveConnection: Boolean(value),
        },
      };
    case "workspace.defaultNewTabConnectionMode":
      return {
        ...settings,
        workspace: {
          ...settings.workspace,
          defaultNewTabConnectionMode: normalizeDefaultNewTabConnectionMode(String(value)),
        },
      };
    case "editor.wordWrap":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          wordWrap: normalizeEditorWordWrap(String(value)),
        },
      };
    case "editor.fontSize":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          fontSize: normalizeEditorFontSize(value),
        },
      };
    case "editor.lineHeight":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          lineHeight: normalizeEditorLineHeight(value),
        },
      };
    case "editor.minimap":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          minimap: Boolean(value),
        },
      };
    case "editor.fontLigatures":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          fontLigatures: Boolean(value),
        },
      };
    case "results.showColumnTypes":
      return {
        ...settings,
        results: {
          ...settings.results,
          showColumnTypes: Boolean(value),
        },
      };
    case "results.rowLimit":
      return {
        ...settings,
        results: {
          ...settings.results,
          rowLimit: normalizeQueryRowLimit(value),
        },
      };
    case "results.initialActivePane":
      return {
        ...settings,
        results: {
          ...settings.results,
          initialActivePane: normalizeResultsInitialActivePane(String(value)),
        },
      };
    case "results.rememberLastOutputFormat":
      return {
        ...settings,
        results: {
          ...settings.results,
          rememberLastOutputFormat: Boolean(value),
        },
      };
    case "results.defaultOutputFormats.postgresql":
      return withDefaultOutputFormat(settings, "postgresql", value);
    case "results.defaultOutputFormats.sqlite":
      return withDefaultOutputFormat(settings, "sqlite", value);
    case "results.defaultOutputFormats.mongodb":
      return withDefaultOutputFormat(settings, "mongodb", value);
    case "results.defaultOutputFormats.neo4j":
      return withDefaultOutputFormat(settings, "neo4j", value);
    case "results.defaultOutputFormats.azuresql":
      return withDefaultOutputFormat(settings, "azuresql", value);
    case "layout.editorResultsPaneRatio":
      return {
        ...settings,
        layout: {
          ...settings.layout,
          editorResultsPaneRatio: normalizeEditorResultsPaneRatio(value),
        },
      };
    case "notifications.maxVisibleToasts":
      return {
        ...settings,
        notifications: {
          ...settings.notifications,
          maxVisibleToasts: normalizeMaxVisibleToasts(value),
        },
      };
    case "notifications.successToastDurationMs":
      return {
        ...settings,
        notifications: {
          ...settings.notifications,
          successToastDurationMs: normalizeSuccessToastDurationMs(value),
        },
      };
    case "notifications.errorToastDurationMs":
      return {
        ...settings,
        notifications: {
          ...settings.notifications,
          errorToastDurationMs: normalizeErrorToastDurationMs(value),
        },
      };
    case "appearance.appColorScheme":
      return {
        ...settings,
        appearance: {
          ...settings.appearance,
          appColorScheme: normalizeAppColorScheme(String(value)),
        },
      };
    case "appearance.editorColorScheme":
      return {
        ...settings,
        appearance: {
          ...settings.appearance,
          editorColorScheme: normalizeEditorColorScheme(String(value)),
        },
      };
    case "project.showHiddenFiles":
      return {
        ...settings,
        project: {
          ...settings.project,
          showHiddenFiles: Boolean(value),
        },
      };
    case "project.fileFilterMode":
      return {
        ...settings,
        project: {
          ...settings.project,
          fileFilterMode: normalizeProjectFileFilterMode(String(value)),
        },
      };
    case "project.restoreExpandedFolders":
      return {
        ...settings,
        project: {
          ...settings.project,
          restoreExpandedFolders: Boolean(value),
        },
      };
  }
}

export function areAppSettingsEqual(left: AppSettings, right: AppSettings) {
  return JSON.stringify(left) === JSON.stringify(right);
}

async function ensureStorageDir() {
  await mkdir(STORAGE_DIR, {
    baseDir: BaseDirectory.AppConfig,
    recursive: true,
  });
}

function normalizeStoredSettings(data: unknown): AppSettings {
  if (typeof data !== "object" || data === null) {
    return DEFAULT_APP_SETTINGS;
  }

  const obj = data as Record<string, unknown>;
  if (obj.version === 3 && typeof obj.settings === "object" && obj.settings !== null) {
    return normalizeAppSettings(obj.settings as AppSettingsInput);
  }

  if (obj.version === 2 && typeof obj.settings === "object" && obj.settings !== null) {
    return normalizeVersion2AppSettings(obj.settings as AppSettingsInput);
  }

  if (obj.version === 1 && typeof obj.settings === "object" && obj.settings !== null) {
    return normalizeLegacyAppSettings(obj.settings as LegacyFlatAppSettings);
  }

  return DEFAULT_APP_SETTINGS;
}

function normalizeVersion2AppSettings(settings?: AppSettingsInput): AppSettings {
  return normalizeAppSettings({
    ...settings,
    layout: {
      toolWindows: migrateLegacyNavigatorPaneRatio(
        settings?.layout?.navigatorPaneRatio,
      ),
      editorResultsPaneRatio: settings?.layout?.editorResultsPaneRatio,
    },
  });
}

function normalizeLegacyAppSettings(settings?: LegacyFlatAppSettings): AppSettings {
  return normalizeAppSettings({
    workspace: {
      tabSwitchingMode: settings?.tabSwitchingMode as TabSwitchingMode | undefined,
      restoreSessionOnLaunch: undefined,
      rememberActiveConnection: undefined,
      defaultNewTabConnectionMode: undefined,
      activeConnectionId: undefined,
    },
    editor: {
      wordWrap: settings?.editorWordWrap as EditorWordWrapMode | undefined,
      fontSize: undefined,
      lineHeight: undefined,
      minimap: undefined,
      fontLigatures: undefined,
    },
    results: {
      showColumnTypes: settings?.showColumnTypes as boolean | undefined,
      rowLimit: settings?.queryRowLimit as number | undefined,
      initialActivePane: undefined,
      rememberLastOutputFormat: undefined,
      defaultOutputFormats: settings?.defaultResultFormats as
        | Partial<Record<DatabaseKind, QueryResultOutputFormat>>
        | undefined,
    },
    layout: {
      toolWindows: migrateLegacyNavigatorPaneRatio(settings?.navigatorPaneRatio),
      editorResultsPaneRatio: undefined,
    },
    notifications: undefined,
    project: undefined,
    activeProjectRootPath: settings?.activeProjectRootPath,
  });
}

function normalizeAppSettings(
  settings?: AppSettingsInput,
): AppSettings {
  return {
    workspace: {
      tabSwitchingMode: normalizeTabSwitchingMode(
        settings?.workspace?.tabSwitchingMode,
      ),
      scratchpadSession: normalizeScratchpadSession(
        settings?.workspace?.scratchpadSession,
      ),
      restoreSessionOnLaunch: normalizeRestoreSessionOnLaunch(
        settings?.workspace?.restoreSessionOnLaunch,
      ),
      rememberActiveConnection: normalizeRememberActiveConnection(
        settings?.workspace?.rememberActiveConnection,
      ),
      defaultNewTabConnectionMode: normalizeDefaultNewTabConnectionMode(
        settings?.workspace?.defaultNewTabConnectionMode,
      ),
      activeConnectionId: normalizeOptionalNonEmptyString(
        settings?.workspace?.activeConnectionId,
      ),
    },
    editor: {
      wordWrap: normalizeEditorWordWrap(settings?.editor?.wordWrap),
      fontSize: normalizeEditorFontSize(settings?.editor?.fontSize),
      lineHeight: normalizeEditorLineHeight(settings?.editor?.lineHeight),
      minimap: normalizeEditorMinimap(settings?.editor?.minimap),
      fontLigatures: normalizeEditorFontLigatures(settings?.editor?.fontLigatures),
    },
    results: {
      showColumnTypes: normalizeShowColumnTypes(
        settings?.results?.showColumnTypes,
      ),
      rowLimit: normalizeQueryRowLimit(settings?.results?.rowLimit),
      initialActivePane: normalizeResultsInitialActivePane(
        settings?.results?.initialActivePane,
      ),
      rememberLastOutputFormat: normalizeRememberLastOutputFormat(
        settings?.results?.rememberLastOutputFormat,
      ),
      defaultOutputFormats: normalizeDefaultOutputFormats(
        settings?.results?.defaultOutputFormats,
      ),
    },
    layout: {
      toolWindows: normalizeToolWindowLayoutState(settings?.layout?.toolWindows),
      editorResultsPaneRatio: normalizeEditorResultsPaneRatio(
        settings?.layout?.editorResultsPaneRatio,
      ),
    },
    notifications: {
      maxVisibleToasts: normalizeMaxVisibleToasts(
        settings?.notifications?.maxVisibleToasts,
      ),
      successToastDurationMs: normalizeSuccessToastDurationMs(
        settings?.notifications?.successToastDurationMs,
      ),
      errorToastDurationMs: normalizeErrorToastDurationMs(
        settings?.notifications?.errorToastDurationMs,
      ),
    },
    appearance: {
      appColorScheme: normalizeAppColorScheme(
        settings?.appearance?.appColorScheme,
      ),
      editorColorScheme: normalizeEditorColorScheme(
        settings?.appearance?.editorColorScheme,
      ),
    },
    project: {
      showHiddenFiles: normalizeShowHiddenFiles(
        settings?.project?.showHiddenFiles,
      ),
      fileFilterMode: normalizeProjectFileFilterMode(
        settings?.project?.fileFilterMode,
      ),
      restoreExpandedFolders: normalizeRestoreExpandedFolders(
        settings?.project?.restoreExpandedFolders,
      ),
      expandedPaths: normalizeExpandedPaths(settings?.project?.expandedPaths),
    },
    activeProjectRootPath: normalizeProjectRootPath(settings?.activeProjectRootPath),
  };
}

function normalizeTabSwitchingMode(
  value: string | undefined,
): TabSwitchingMode {
  return value === "lastViewed" ? value : DEFAULT_APP_SETTINGS.workspace.tabSwitchingMode;
}

function normalizeEditorWordWrap(
  value: string | undefined,
): EditorWordWrapMode {
  return value === "on" ? value : DEFAULT_APP_SETTINGS.editor.wordWrap;
}

function normalizeRestoreSessionOnLaunch(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.workspace.restoreSessionOnLaunch;
}

function normalizeRememberActiveConnection(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.workspace.rememberActiveConnection;
}

function normalizeDefaultNewTabConnectionMode(
  value: string | undefined,
): DefaultNewTabConnectionMode {
  return value === "none" ? value : DEFAULT_APP_SETTINGS.workspace.defaultNewTabConnectionMode;
}

function normalizeShowColumnTypes(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.results.showColumnTypes;
}

function normalizeQueryRowLimit(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  return DEFAULT_APP_SETTINGS.results.rowLimit;
}

function normalizeDefaultOutputFormats(
  value: unknown,
): Record<DatabaseKind, QueryResultOutputFormat> {
  const input =
    typeof value === "object" && value !== null
      ? (value as Partial<Record<DatabaseKind, unknown>>)
      : {};

  return {
    postgresql: normalizeResultOutputFormat(
      input.postgresql,
      DEFAULT_RESULT_OUTPUT_FORMATS.postgresql,
    ),
    sqlite: normalizeResultOutputFormat(
      input.sqlite,
      DEFAULT_RESULT_OUTPUT_FORMATS.sqlite,
    ),
    mongodb: normalizeResultOutputFormat(
      input.mongodb,
      DEFAULT_RESULT_OUTPUT_FORMATS.mongodb,
    ),
    neo4j: normalizeResultOutputFormat(
      input.neo4j,
      DEFAULT_RESULT_OUTPUT_FORMATS.neo4j,
    ),
    azuresql: normalizeResultOutputFormat(
      input.azuresql,
      DEFAULT_RESULT_OUTPUT_FORMATS.azuresql,
    ),
  };
}

function normalizeResultOutputFormat(
  value: unknown,
  fallback: QueryResultOutputFormat,
): QueryResultOutputFormat {
  return value === "table" || value === "json" || value === "graph" ? value : fallback;
}

function normalizeEditorResultsPaneRatio(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(Math.max(value, 0.25), 0.78);
  }
  return DEFAULT_APP_SETTINGS.layout.editorResultsPaneRatio;
}

function normalizeEditorFontSize(value: unknown): number {
  return normalizeIntegerInRange(value, 12, 24, DEFAULT_APP_SETTINGS.editor.fontSize);
}

function normalizeEditorLineHeight(value: unknown): number {
  return normalizeIntegerInRange(value, 18, 36, DEFAULT_APP_SETTINGS.editor.lineHeight);
}

function normalizeEditorMinimap(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.editor.minimap;
}

function normalizeEditorFontLigatures(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.editor.fontLigatures;
}

function normalizeResultsInitialActivePane(
  value: string | undefined,
): ResultsInitialActivePane {
  return value === "logs" ? value : DEFAULT_APP_SETTINGS.results.initialActivePane;
}

function normalizeRememberLastOutputFormat(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.results.rememberLastOutputFormat;
}

function normalizeMaxVisibleToasts(value: unknown): number {
  return normalizeIntegerInRange(
    value,
    1,
    10,
    DEFAULT_APP_SETTINGS.notifications.maxVisibleToasts,
  );
}

function normalizeSuccessToastDurationMs(value: unknown): number {
  return normalizeIntegerInRange(
    value,
    1000,
    20000,
    DEFAULT_APP_SETTINGS.notifications.successToastDurationMs,
  );
}

function normalizeErrorToastDurationMs(value: unknown): number {
  return normalizeIntegerInRange(
    value,
    1000,
    30000,
    DEFAULT_APP_SETTINGS.notifications.errorToastDurationMs,
  );
}

function normalizeAppColorScheme(value: string | undefined): AppColorScheme {
  return isAppColorScheme(value) ? value : DEFAULT_APP_SETTINGS.appearance.appColorScheme;
}

function normalizeEditorColorScheme(
  value: string | undefined,
): EditorColorScheme {
  return isEditorColorScheme(value)
    ? value
    : DEFAULT_APP_SETTINGS.appearance.editorColorScheme;
}

function normalizeShowHiddenFiles(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.project.showHiddenFiles;
}

function normalizeProjectFileFilterMode(
  value: string | undefined,
): ProjectFileFilterMode {
  return value === "queryFiles" ? value : DEFAULT_APP_SETTINGS.project.fileFilterMode;
}

function normalizeRestoreExpandedFolders(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.project.restoreExpandedFolders;
}

function normalizeProjectRootPath(
  value: string | undefined,
): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function normalizeExpandedPaths(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const paths = value.flatMap((entry) =>
    typeof entry === "string" && entry.length > 0 ? [entry] : [],
  );

  return Array.from(new Set(paths));
}

function withDefaultOutputFormat(
  settings: AppSettings,
  databaseKind: DatabaseKind,
  value: boolean | number | string,
): AppSettings {
  return {
    ...settings,
    results: {
      ...settings.results,
      defaultOutputFormats: {
        ...settings.results.defaultOutputFormats,
        [databaseKind]: normalizeResultOutputFormat(
          value,
          DEFAULT_RESULT_OUTPUT_FORMATS[databaseKind],
        ),
      },
    },
  };
}

function normalizeScratchpadSession(value: unknown): ScratchpadSession {
  if (typeof value !== "object" || value === null) {
    return { tabs: [] };
  }

  const obj = value as Record<string, unknown>;
  const seenIds = new Set<string>();
  const tabs = Array.isArray(obj.tabs)
    ? obj.tabs.flatMap((tab, index) => {
        const normalized = normalizeScratchpadTab(tab, index);

        if (!normalized || seenIds.has(normalized.id)) {
          return [];
        }

        seenIds.add(normalized.id);
        return [normalized];
      })
    : [];

  const activeTabId =
    typeof obj.activeTabId === "string" &&
    tabs.some((tab) => tab.id === obj.activeTabId)
      ? obj.activeTabId
      : tabs[0]?.id;

  return {
    tabs,
    activeTabId,
  };
}

function normalizeScratchpadTab(
  value: unknown,
  index: number,
): ScratchpadTabSnapshot | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const obj = value as Record<string, unknown>;
  const id = normalizeNonEmptyString(obj.id) ?? `scratchpad-${index + 1}`;
  const title = normalizeNonEmptyString(obj.title) ?? `Scratch ${index + 1}`;

  return {
    id,
    title,
    connectionId: normalizeNonEmptyString(obj.connectionId),
    query: typeof obj.query === "string" ? obj.query : "",
  };
}

function normalizeNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function normalizeOptionalNonEmptyString(value: unknown): string | undefined {
  return normalizeNonEmptyString(value);
}

function normalizeIntegerInRange(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(max, Math.max(min, Math.round(value)));
  }

  return fallback;
}
