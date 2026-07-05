import {
  BaseDirectory,
  exists,
  mkdir,
  readTextFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import { open, save } from "@tauri-apps/plugin-dialog";

import {
  isAppColorScheme,
  isEditorColorScheme,
} from "./appearance";
import { logger } from "./logger";
import {
  DEFAULT_QUERY_HISTORY_SETTINGS,
  normalizeQueryHistorySettings,
} from "./queryHistory";
import { isDatabaseKind } from "./query";
import { parseSnippetLibrary, serializeSnippetLibrary } from "./snippets";
import { normalizeSnippets } from "./snippets";
import { normalizeVariables } from "./variables";
import {
  DEFAULT_TOOL_WINDOW_DEFAULTS,
  createDefaultToolWindowLayout,
  migrateLegacyNavigatorPaneRatio,
  normalizeToolWindowDefaults,
  normalizeToolWindowLayoutState,
} from "./toolWindows";
import type {
  AppSettings,
  AppSettingsExportPayload,
  AppSettingsExportScope,
  AppSettingsPath,
  AppSessionState,
  AppColorScheme,
  AppLayoutStateStore,
  AppPreferencesSettings,
  AppSettingsSchemaVersion,
  AppVariablesStore,
  DefaultNewTabConnectionMode,
  DatabaseKind,
  EditorColorScheme,
  EditorRenderWhitespaceMode,
  EditorWordWrapMode,
  ProjectFileFilterMode,
  QueryHistorySettings,
  QueryHistoryStore,
  QueryResultOutputFormat,
  ResultsInitialActivePane,
  RecentFileEntry,
  RecentProjectEntry,
  ScratchpadSession,
  ScratchpadTabSnapshot,
  StoredAppSettings,
  TabSwitchingMode,
  ToolWindowDefaults,
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
} from "../types";

const STORAGE_DIR = "dbadger";
const SETTINGS_FILE = `${STORAGE_DIR}/settings.json`;
const SESSION_FILE = `${STORAGE_DIR}/session.json`;
const LAYOUT_FILE = `${STORAGE_DIR}/layout.json`;
const QUERY_HISTORY_FILE = `${STORAGE_DIR}/query-history.json`;
const SNIPPETS_FILE = `${STORAGE_DIR}/snippets.json`;
const VARIABLES_FILE = `${STORAGE_DIR}/variables.json`;
const LEGACY_SETTINGS_BACKUP_FILE = `${STORAGE_DIR}/settings-legacy-combined.backup.json`;
const CURRENT_SETTINGS_VERSION: AppSettingsSchemaVersion = "1.0.0";
const MAX_RECENT_ITEMS = 10;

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
    showRowNumbers?: AppSettings["results"]["showRowNumbers"];
    rowLimit?: AppSettings["results"]["rowLimit"];
    initialActivePane?: AppSettings["results"]["initialActivePane"];
    rememberLastOutputFormat?: AppSettings["results"]["rememberLastOutputFormat"];
    defaultOutputFormats?: Partial<Record<DatabaseKind, QueryResultOutputFormat>>;
  };
  layout?: {
    toolWindows?: ToolWindowLayoutState;
    toolWindowDefaults?: Partial<{
      [K in keyof AppSettings["layout"]["toolWindowDefaults"]]: Partial<
        AppSettings["layout"]["toolWindowDefaults"][K]
      >;
    }>;
    editorResultsPaneRatio?: AppSettings["layout"]["editorResultsPaneRatio"];
  };
  notifications?: Partial<AppSettings["notifications"]>;
  appearance?: Partial<AppSettings["appearance"]>;
  project?: Partial<AppSettings["project"]>;
  queryHistory?: Partial<QueryHistorySettings>;
  diagnostics?: Partial<AppSettings["diagnostics"]>;
  variables?: Partial<AppSettings["variables"]>;
  snippets?: Partial<AppSettings["snippets"]>;
  recentFiles?: AppSettings["recentFiles"];
  recentProjects?: AppSettings["recentProjects"];
  activeProjectRootPath?: string;
}

export interface AppSettingsSaveOptions {
  reason?:
    | "queryHistory"
    | "settings"
    | "workspace"
    | "layout"
    | "project"
    | "files"
    | "snippets";
}

interface AppSettingsInput {
  workspace?: Partial<Record<keyof AppSettings["workspace"] | "restoreSessionOnLaunch", unknown>>;
  editor?: Partial<Record<keyof AppSettings["editor"], unknown>>;
  results?: {
    showColumnTypes?: unknown;
    showRowNumbers?: unknown;
    rowLimit?: unknown;
    initialActivePane?: unknown;
    rememberLastOutputFormat?: unknown;
    defaultOutputFormats?: Partial<Record<DatabaseKind, QueryResultOutputFormat>>;
  };
  layout?: {
    toolWindows?: unknown;
    toolWindowDefaults?: unknown;
    editorResultsPaneRatio?: unknown;
    navigatorPaneRatio?: unknown;
  };
  notifications?: Partial<Record<keyof AppSettings["notifications"], unknown>>;
  appearance?: Partial<Record<keyof AppSettings["appearance"], unknown>>;
  project?: Partial<Record<keyof AppSettings["project"], unknown>>;
  queryHistory?: unknown;
  diagnostics?: Partial<Record<keyof AppSettings["diagnostics"], unknown>>;
  variables?: unknown;
  snippets?: unknown;
  recentFiles?: unknown;
  recentProjects?: unknown;
  activeProjectRootPath?: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  workspace: {
    tabSwitchingMode: "cycle",
    scratchpadSession: {
      tabs: [],
    },
    restoreProjectOnLaunch: true,
    restoreScratchpadOnLaunch: true,
    confirmBeforeClosingDirtyTabs: true,
    confirmBeforeClosingWindow: true,
    rememberActiveConnection: false,
    defaultNewTabConnectionMode: "active",
    activeConnectionId: undefined,
  },
  editor: {
    wordWrap: "off",
    lineNumbers: true,
    renderWhitespace: "selection",
    scrollBeyondLastLine: false,
    tabSize: 4,
    insertSpaces: true,
    fontSize: 14,
    lineHeight: 22,
    minimap: false,
    fontLigatures: true,
  },
  results: {
    showColumnTypes: true,
    showRowNumbers: true,
    rowLimit: 1000,
    initialActivePane: "firstResult",
    rememberLastOutputFormat: false,
    defaultOutputFormats: { ...DEFAULT_RESULT_OUTPUT_FORMATS },
  },
  layout: {
    toolWindows: createDefaultToolWindowLayout(DEFAULT_TOOL_WINDOW_DEFAULTS),
    toolWindowDefaults: DEFAULT_TOOL_WINDOW_DEFAULTS,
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
    findReplaceAutoRefresh: true,
    expandedPaths: [],
  },
  queryHistory: DEFAULT_QUERY_HISTORY_SETTINGS,
  diagnostics: {
    debugConsoleLogging: false,
  },
  variables: {
    app: [],
  },
  snippets: {
    app: [],
  },
  recentFiles: [],
  recentProjects: [],
  activeProjectRootPath: undefined,
};

export async function loadAppSettings(): Promise<AppSettings> {
  logger.info("settings.load.start");
  await ensureStorageDir();
  const hasSettingsFile = await exists(SETTINGS_FILE, {
    baseDir: BaseDirectory.AppConfig,
  });

  if (!hasSettingsFile) {
    await writeAllSettingsStores(DEFAULT_APP_SETTINGS);
    logger.info("settings.load.defaultsCreated", {
      version: CURRENT_SETTINGS_VERSION,
    });
    return DEFAULT_APP_SETTINGS;
  }

  const raw = await readTextFile(SETTINGS_FILE, {
    baseDir: BaseDirectory.AppConfig,
  });
  const parsed: unknown = JSON.parse(raw);
  const normalized = await normalizeStoredSettingsWithSplitStores(parsed, raw);
  logger.info("settings.load.success", {
    version: getStoredSettingsVersion(parsed),
    debugConsoleLogging: normalized.diagnostics.debugConsoleLogging,
  });
  return normalized;
}

export async function saveAppSettings(
  settings: AppSettings,
  options?: AppSettingsSaveOptions,
): Promise<void> {
  logger.info("settings.save.start", {
    version: CURRENT_SETTINGS_VERSION,
    debugConsoleLogging: settings.diagnostics.debugConsoleLogging,
    ...settingsSaveReasonPayload(options),
  });
  await ensureStorageDir();
  await writeAllSettingsStores(settings);
  logger.info("settings.save.success", {
    version: CURRENT_SETTINGS_VERSION,
    ...settingsSaveReasonPayload(options),
  });
}

export async function exportAppSettings(
  settings: AppSettings,
  scope: AppSettingsExportScope = "fullBackup",
): Promise<string | undefined> {
  logger.info("settings.export.start", {
    version: CURRENT_SETTINGS_VERSION,
    scope,
  });
  const destination = await save({
    title: "Export Settings",
    defaultPath:
      scope === "preferences"
        ? "dbadger-preferences.json"
        : scope === "preferencesAndLibraries"
          ? "dbadger-preferences-and-libraries.json"
          : "dbadger-full-backup.json",
    filters: [
      {
        name: "JSON",
        extensions: ["json"],
      },
    ],
  });

  if (!destination) {
    logger.info("settings.export.cancelled");
    return undefined;
  }

  const payload = createSettingsExportPayload(settings, scope);

  await writeTextFile(destination, JSON.stringify(payload, null, 2));
  logger.info("settings.export.success", { destination, scope });
  return destination;
}

export async function importAppSettings(): Promise<AppSettings | undefined> {
  const selected = await open({
    title: "Import DBadger Settings",
    filters: [
      {
        name: "JSON",
        extensions: ["json"],
      },
    ],
  });

  if (!selected || Array.isArray(selected)) {
    logger.info("settings.import.cancelled");
    return undefined;
  }

  const raw = await readTextFile(selected);
  const parsed = JSON.parse(raw) as unknown;
  const imported = normalizeImportPayload(parsed);

  await writeAllSettingsStores(imported);
  logger.info("settings.import.success", {
    source: selected,
    queryHistoryEntryCount: imported.queryHistory.entries.length,
    snippetCount: imported.snippets.app.length,
    variableCount: imported.variables.app.length,
  });
  return imported;
}

async function normalizeStoredSettingsWithSplitStores(
  parsedSettingsFile: unknown,
  rawSettingsFile: string,
): Promise<AppSettings> {
  if (isLegacyCombinedSettingsFile(parsedSettingsFile)) {
    const migrated = normalizeStoredSettings(parsedSettingsFile);
    await migrateLegacyCombinedSettings(rawSettingsFile, migrated);
    return migrated;
  }

  const preferences = normalizeStoredSettings(parsedSettingsFile);
  const [session, layout, queryHistoryEntries, snippets, variables] =
    await Promise.all([
      loadOptionalJsonStore(SESSION_FILE),
      loadOptionalJsonStore(LAYOUT_FILE),
      loadOptionalJsonStore(QUERY_HISTORY_FILE),
      loadOptionalJsonStore(SNIPPETS_FILE),
      loadOptionalJsonStore(VARIABLES_FILE),
    ]);

  return normalizeAppSettings({
    ...preferences,
    workspace: {
      ...preferences.workspace,
      ...(isRecord(session) && isRecord(session.workspace)
        ? {
            scratchpadSession: session.workspace.scratchpadSession,
            activeConnectionId: session.workspace.activeConnectionId,
          }
        : {}),
    },
    layout: {
      ...preferences.layout,
      ...(isRecord(layout) && isRecord(layout.layout)
        ? { toolWindows: layout.layout.toolWindows }
        : {}),
    },
    project: {
      ...preferences.project,
      ...(isRecord(session) && isRecord(session.project)
        ? { expandedPaths: session.project.expandedPaths }
        : {}),
    },
    queryHistory: {
      ...preferences.queryHistory,
      entries: normalizeQueryHistoryEntriesStore(queryHistoryEntries),
    },
    snippets: {
      app: normalizeAppSnippetsStore(snippets),
    },
    variables: {
      app: normalizeAppVariablesStore(variables),
    },
    recentFiles: isRecord(session) ? session.recentFiles : undefined,
    recentProjects: isRecord(session) ? session.recentProjects : undefined,
    activeProjectRootPath: isRecord(session)
      ? normalizeProjectRootPath(session.activeProjectRootPath as string | undefined)
      : undefined,
  });
}

async function migrateLegacyCombinedSettings(
  rawSettingsFile: string,
  settings: AppSettings,
) {
  logger.info("settings.migration.combined.start", {
    targetVersion: CURRENT_SETTINGS_VERSION,
  });
  await writeTextFile(LEGACY_SETTINGS_BACKUP_FILE, rawSettingsFile, {
    baseDir: BaseDirectory.AppConfig,
  });
  await writeAllSettingsStores(settings);
  logger.info("settings.migration.combined.success", {
    targetVersion: CURRENT_SETTINGS_VERSION,
    queryHistoryEntryCount: settings.queryHistory.entries.length,
    snippetCount: settings.snippets.app.length,
    variableCount: settings.variables.app.length,
  });
}

async function loadOptionalJsonStore(path: string): Promise<unknown> {
  const hasFile = await exists(path, {
    baseDir: BaseDirectory.AppConfig,
  });

  if (!hasFile) {
    return undefined;
  }

  return JSON.parse(
    await readTextFile(path, {
      baseDir: BaseDirectory.AppConfig,
    }),
  ) as unknown;
}

async function writeAllSettingsStores(settings: AppSettings) {
  const normalized = normalizeAppSettings(settings);

  await Promise.all([
    writeJsonStore(SETTINGS_FILE, createStoredPreferences(normalized)),
    writeJsonStore(SESSION_FILE, createSessionStateStore(normalized)),
    writeJsonStore(LAYOUT_FILE, createLayoutStateStore(normalized)),
    writeJsonStore(QUERY_HISTORY_FILE, createQueryHistoryStore(normalized)),
    writeJsonStore(SNIPPETS_FILE, parseSnippetLibraryJsonSafe(
      serializeSnippetLibrary(normalized.snippets.app),
    )),
    writeJsonStore(VARIABLES_FILE, createVariablesStore(normalized)),
  ]);
}

async function writeJsonStore(path: string, payload: unknown) {
  await writeTextFile(path, JSON.stringify(payload, null, 2), {
    baseDir: BaseDirectory.AppConfig,
  });
}

function createStoredPreferences(settings: AppSettings): StoredAppSettings {
  return {
    version: CURRENT_SETTINGS_VERSION,
    settings: toPreferencesSettings(settings),
  };
}

function toPreferencesSettings(settings: AppSettings): AppPreferencesSettings {
  return {
    workspace: {
      tabSwitchingMode: settings.workspace.tabSwitchingMode,
      restoreProjectOnLaunch: settings.workspace.restoreProjectOnLaunch,
      restoreScratchpadOnLaunch: settings.workspace.restoreScratchpadOnLaunch,
      confirmBeforeClosingDirtyTabs: settings.workspace.confirmBeforeClosingDirtyTabs,
      confirmBeforeClosingWindow: settings.workspace.confirmBeforeClosingWindow,
      rememberActiveConnection: settings.workspace.rememberActiveConnection,
      defaultNewTabConnectionMode: settings.workspace.defaultNewTabConnectionMode,
    },
    editor: { ...settings.editor },
    results: {
      ...settings.results,
      defaultOutputFormats: { ...settings.results.defaultOutputFormats },
    },
    layout: {
      toolWindowDefaults: cloneToolWindowDefaults(settings.layout.toolWindowDefaults),
      editorResultsPaneRatio: settings.layout.editorResultsPaneRatio,
    },
    notifications: { ...settings.notifications },
    appearance: { ...settings.appearance },
    project: {
      showHiddenFiles: settings.project.showHiddenFiles,
      fileFilterMode: settings.project.fileFilterMode,
      restoreExpandedFolders: settings.project.restoreExpandedFolders,
      findReplaceAutoRefresh: settings.project.findReplaceAutoRefresh,
    },
    queryHistory: {
      enabled: settings.queryHistory.enabled,
      recordQueryText: settings.queryHistory.recordQueryText,
      recordResultSnapshots: settings.queryHistory.recordResultSnapshots,
      snapshotRowLimit: settings.queryHistory.snapshotRowLimit,
      recordFailedQueries: settings.queryHistory.recordFailedQueries,
      maxEntries: settings.queryHistory.maxEntries,
      maxAgeDays: settings.queryHistory.maxAgeDays,
    },
    diagnostics: { ...settings.diagnostics },
  };
}

function createSessionStateStore(settings: AppSettings): AppSessionState {
  return {
    version: 1,
    workspace: {
      scratchpadSession: settings.workspace.scratchpadSession,
      activeConnectionId: settings.workspace.activeConnectionId,
    },
    project: {
      expandedPaths: [...settings.project.expandedPaths],
    },
    recentFiles: [...settings.recentFiles],
    recentProjects: [...settings.recentProjects],
    activeProjectRootPath: settings.activeProjectRootPath,
  };
}

function createLayoutStateStore(settings: AppSettings): AppLayoutStateStore {
  return {
    version: 1,
    layout: {
      toolWindows: settings.layout.toolWindows,
    },
  };
}

function createQueryHistoryStore(settings: AppSettings): QueryHistoryStore {
  return {
    version: 1,
    entries: settings.queryHistory.entries,
  };
}

function createVariablesStore(settings: AppSettings): AppVariablesStore {
  return {
    version: 1,
    variables: normalizeVariables(settings.variables.app, "app"),
  };
}

function createSettingsExportPayload(
  settings: AppSettings,
  scope: AppSettingsExportScope,
): AppSettingsExportPayload {
  const normalized = normalizeAppSettings(settings);
  return {
    version: 1,
    scope,
    exportedAt: new Date().toISOString(),
    preferences: createStoredPreferences(normalized),
    ...(scope !== "preferences"
      ? {
          snippets: parseSnippetLibraryJsonSafe(
            serializeSnippetLibrary(normalized.snippets.app),
          ),
          variables: createVariablesStore(normalized),
        }
      : {}),
    ...(scope === "fullBackup"
      ? {
          session: createSessionStateStore(normalized),
          layout: createLayoutStateStore(normalized),
          queryHistory: createQueryHistoryStore(normalized),
        }
      : {}),
  };
}

function normalizeImportPayload(value: unknown): AppSettings {
  if (!isRecord(value)) {
    return DEFAULT_APP_SETTINGS;
  }

  if (value.version === 1 && isRecord(value.preferences)) {
    const preferences = normalizeStoredSettings(value.preferences);
    return normalizeAppSettings({
      ...preferences,
      ...(isRecord(value.session)
        ? {
            workspace: {
              ...preferences.workspace,
              ...(isRecord(value.session.workspace)
                ? {
                    scratchpadSession: value.session.workspace.scratchpadSession,
                    activeConnectionId: value.session.workspace.activeConnectionId,
                  }
                : {}),
            },
            project: {
              ...preferences.project,
              ...(isRecord(value.session.project)
                ? { expandedPaths: value.session.project.expandedPaths }
                : {}),
            },
            recentFiles: value.session.recentFiles,
            recentProjects: value.session.recentProjects,
            activeProjectRootPath: value.session.activeProjectRootPath as string | undefined,
          }
        : {}),
      layout: {
        ...preferences.layout,
        ...(isRecord(value.layout) && isRecord(value.layout.layout)
          ? { toolWindows: value.layout.layout.toolWindows }
          : {}),
      },
      queryHistory: {
        ...preferences.queryHistory,
        entries: normalizeQueryHistoryEntriesStore(value.queryHistory),
      },
      snippets: {
        app: normalizeAppSnippetsStore(value.snippets),
      },
      variables: {
        app: normalizeAppVariablesStore(value.variables),
      },
    });
  }

  return normalizeStoredSettings(value);
}

function normalizeQueryHistoryEntriesStore(value: unknown) {
  const entries = isRecord(value) && Array.isArray(value.entries)
    ? value.entries
    : [];
  return normalizeQueryHistorySettings({
    ...DEFAULT_QUERY_HISTORY_SETTINGS,
    entries,
  }).entries;
}

function normalizeAppSnippetsStore(value: unknown) {
  if (!isRecord(value)) {
    return [];
  }

  if (value.version === 1 && Array.isArray(value.snippets)) {
    return parseSnippetLibrary(value).library.snippets;
  }

  return normalizeSnippets(value.snippets);
}

function normalizeAppVariablesStore(value: unknown) {
  if (!isRecord(value)) {
    return [];
  }

  return normalizeVariables(value.variables, "app");
}

function parseSnippetLibraryJsonSafe(raw: string) {
  return parseSnippetLibrary(JSON.parse(raw) as unknown).library;
}

function cloneToolWindowDefaults(defaults: ToolWindowDefaults): ToolWindowDefaults {
  return {
    projectFiles: { ...defaults.projectFiles },
    databaseSchemas: { ...defaults.databaseSchemas },
    searchResults: { ...defaults.searchResults },
    queryHistory: { ...defaults.queryHistory },
    snippets: { ...defaults.snippets },
    diagnosticsLogs: { ...defaults.diagnosticsLogs },
    storedVariables: { ...defaults.storedVariables },
  };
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
      toolWindowDefaults: {
        ...current.layout.toolWindowDefaults,
        ...(patch.layout?.toolWindowDefaults
          ? {
              projectFiles: {
                ...current.layout.toolWindowDefaults.projectFiles,
                ...patch.layout.toolWindowDefaults.projectFiles,
              },
              databaseSchemas: {
                ...current.layout.toolWindowDefaults.databaseSchemas,
                ...patch.layout.toolWindowDefaults.databaseSchemas,
              },
              searchResults: {
                ...current.layout.toolWindowDefaults.searchResults,
                ...patch.layout.toolWindowDefaults.searchResults,
              },
              queryHistory: {
                ...current.layout.toolWindowDefaults.queryHistory,
                ...patch.layout.toolWindowDefaults.queryHistory,
              },
              snippets: {
                ...current.layout.toolWindowDefaults.snippets,
                ...patch.layout.toolWindowDefaults.snippets,
              },
              diagnosticsLogs: {
                ...current.layout.toolWindowDefaults.diagnosticsLogs,
                ...patch.layout.toolWindowDefaults.diagnosticsLogs,
              },
              storedVariables: {
                ...current.layout.toolWindowDefaults.storedVariables,
                ...patch.layout.toolWindowDefaults.storedVariables,
              },
            }
          : {}),
      },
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
    queryHistory: {
      ...current.queryHistory,
      ...patch.queryHistory,
      entries: patch.queryHistory?.entries ?? current.queryHistory.entries,
    },
    diagnostics: {
      ...current.diagnostics,
      ...patch.diagnostics,
    },
    variables: {
      ...current.variables,
      ...patch.variables,
      app: patch.variables?.app ?? current.variables.app,
    },
    snippets: {
      ...current.snippets,
      ...patch.snippets,
      app: patch.snippets?.app ?? current.snippets.app,
    },
    recentFiles:
      "recentFiles" in patch ? patch.recentFiles ?? [] : current.recentFiles,
    recentProjects:
      "recentProjects" in patch ? patch.recentProjects ?? [] : current.recentProjects,
    activeProjectRootPath:
      "activeProjectRootPath" in patch
        ? patch.activeProjectRootPath
        : current.activeProjectRootPath,
  };

  return normalizeAppSettings(next);
}

export function makeResetAppSettings(current: AppSettings = DEFAULT_APP_SETTINGS): AppSettings {
  return {
    ...DEFAULT_APP_SETTINGS,
    workspace: {
      ...DEFAULT_APP_SETTINGS.workspace,
      scratchpadSession: current.workspace.scratchpadSession,
      activeConnectionId: current.workspace.activeConnectionId,
    },
    editor: { ...DEFAULT_APP_SETTINGS.editor },
    results: {
      ...DEFAULT_APP_SETTINGS.results,
      defaultOutputFormats: { ...DEFAULT_APP_SETTINGS.results.defaultOutputFormats },
    },
    layout: {
      ...DEFAULT_APP_SETTINGS.layout,
      toolWindows: current.layout.toolWindows,
      toolWindowDefaults: cloneToolWindowDefaults(
        DEFAULT_APP_SETTINGS.layout.toolWindowDefaults,
      ),
    },
    notifications: { ...DEFAULT_APP_SETTINGS.notifications },
    appearance: { ...DEFAULT_APP_SETTINGS.appearance },
    project: {
      ...DEFAULT_APP_SETTINGS.project,
      expandedPaths: [...current.project.expandedPaths],
    },
    queryHistory: {
      ...DEFAULT_APP_SETTINGS.queryHistory,
      entries: [...current.queryHistory.entries],
    },
    diagnostics: { ...DEFAULT_APP_SETTINGS.diagnostics },
    variables: {
      app: [...current.variables.app],
    },
    snippets: {
      app: [...current.snippets.app],
    },
    recentFiles: [...current.recentFiles],
    recentProjects: [...current.recentProjects],
    activeProjectRootPath: current.activeProjectRootPath,
  };
}

export function recordRecentFile(
  settings: AppSettings,
  file: { path: string; name: string; lastOpenedAt?: string },
): AppSettings {
  return {
    ...settings,
    recentFiles: recordRecentEntry(settings.recentFiles, file),
  };
}

export function recordRecentProject(
  settings: AppSettings,
  project: { path: string; name: string; lastOpenedAt?: string },
): AppSettings {
  return {
    ...settings,
    recentProjects: recordRecentEntry(settings.recentProjects, project),
  };
}

export function removeRecentFile(settings: AppSettings, path: string): AppSettings {
  return {
    ...settings,
    recentFiles: settings.recentFiles.filter((entry) => entry.path !== path),
  };
}

export function removeRecentProject(settings: AppSettings, path: string): AppSettings {
  return {
    ...settings,
    recentProjects: settings.recentProjects.filter((entry) => entry.path !== path),
  };
}

export function getAppSettingValue(
  settings: AppSettings,
  path: AppSettingsPath,
): boolean | number | string | undefined {
  switch (path) {
    case "workspace.tabSwitchingMode":
      return settings.workspace.tabSwitchingMode;
    case "workspace.restoreProjectOnLaunch":
      return settings.workspace.restoreProjectOnLaunch;
    case "workspace.restoreScratchpadOnLaunch":
      return settings.workspace.restoreScratchpadOnLaunch;
    case "workspace.confirmBeforeClosingDirtyTabs":
      return settings.workspace.confirmBeforeClosingDirtyTabs;
    case "workspace.confirmBeforeClosingWindow":
      return settings.workspace.confirmBeforeClosingWindow;
    case "workspace.rememberActiveConnection":
      return settings.workspace.rememberActiveConnection;
    case "workspace.defaultNewTabConnectionMode":
      return settings.workspace.defaultNewTabConnectionMode;
    case "editor.wordWrap":
      return settings.editor.wordWrap;
    case "editor.lineNumbers":
      return settings.editor.lineNumbers;
    case "editor.renderWhitespace":
      return settings.editor.renderWhitespace;
    case "editor.scrollBeyondLastLine":
      return settings.editor.scrollBeyondLastLine;
    case "editor.tabSize":
      return settings.editor.tabSize;
    case "editor.insertSpaces":
      return settings.editor.insertSpaces;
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
    case "results.showRowNumbers":
      return settings.results.showRowNumbers;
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
    case "layout.toolWindowDefaults.projectFiles.openOnStartup":
      return settings.layout.toolWindowDefaults.projectFiles.openOnStartup;
    case "layout.toolWindowDefaults.projectFiles.defaultSide":
      return settings.layout.toolWindowDefaults.projectFiles.defaultSide;
    case "layout.toolWindowDefaults.databaseSchemas.openOnStartup":
      return settings.layout.toolWindowDefaults.databaseSchemas.openOnStartup;
    case "layout.toolWindowDefaults.databaseSchemas.defaultSide":
      return settings.layout.toolWindowDefaults.databaseSchemas.defaultSide;
    case "layout.toolWindowDefaults.searchResults.openOnStartup":
      return settings.layout.toolWindowDefaults.searchResults.openOnStartup;
    case "layout.toolWindowDefaults.searchResults.defaultSide":
      return settings.layout.toolWindowDefaults.searchResults.defaultSide;
    case "layout.toolWindowDefaults.queryHistory.openOnStartup":
      return settings.layout.toolWindowDefaults.queryHistory.openOnStartup;
    case "layout.toolWindowDefaults.queryHistory.defaultSide":
      return settings.layout.toolWindowDefaults.queryHistory.defaultSide;
    case "layout.toolWindowDefaults.snippets.openOnStartup":
      return settings.layout.toolWindowDefaults.snippets.openOnStartup;
    case "layout.toolWindowDefaults.snippets.defaultSide":
      return settings.layout.toolWindowDefaults.snippets.defaultSide;
    case "layout.toolWindowDefaults.diagnosticsLogs.openOnStartup":
      return settings.layout.toolWindowDefaults.diagnosticsLogs.openOnStartup;
    case "layout.toolWindowDefaults.diagnosticsLogs.defaultSide":
      return settings.layout.toolWindowDefaults.diagnosticsLogs.defaultSide;
    case "layout.toolWindowDefaults.storedVariables.openOnStartup":
      return settings.layout.toolWindowDefaults.storedVariables.openOnStartup;
    case "layout.toolWindowDefaults.storedVariables.defaultSide":
      return settings.layout.toolWindowDefaults.storedVariables.defaultSide;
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
    case "project.findReplaceAutoRefresh":
      return settings.project.findReplaceAutoRefresh;
    case "queryHistory.enabled":
      return settings.queryHistory.enabled;
    case "queryHistory.recordQueryText":
      return settings.queryHistory.recordQueryText;
    case "queryHistory.recordResultSnapshots":
      return settings.queryHistory.recordResultSnapshots;
    case "queryHistory.snapshotRowLimit":
      return settings.queryHistory.snapshotRowLimit;
    case "queryHistory.recordFailedQueries":
      return settings.queryHistory.recordFailedQueries;
    case "queryHistory.maxEntries":
      return settings.queryHistory.maxEntries;
    case "queryHistory.maxAgeDays":
      return settings.queryHistory.maxAgeDays;
    case "diagnostics.debugConsoleLogging":
      return settings.diagnostics.debugConsoleLogging;
    default:
      return undefined;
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
    case "workspace.restoreProjectOnLaunch": {
      const restoreProjectOnLaunch = Boolean(value);
      return {
        ...settings,
        workspace: {
          ...settings.workspace,
          restoreProjectOnLaunch,
        },
      };
    }
    case "workspace.restoreScratchpadOnLaunch": {
      const restoreScratchpadOnLaunch = Boolean(value);
      return {
        ...settings,
        workspace: {
          ...settings.workspace,
          restoreScratchpadOnLaunch,
        },
      };
    }
    case "workspace.confirmBeforeClosingDirtyTabs":
      return {
        ...settings,
        workspace: {
          ...settings.workspace,
          confirmBeforeClosingDirtyTabs: Boolean(value),
        },
      };
    case "workspace.confirmBeforeClosingWindow":
      return {
        ...settings,
        workspace: {
          ...settings.workspace,
          confirmBeforeClosingWindow: Boolean(value),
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
    case "editor.lineNumbers":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          lineNumbers: Boolean(value),
        },
      };
    case "editor.renderWhitespace":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          renderWhitespace: normalizeEditorRenderWhitespace(String(value)),
        },
      };
    case "editor.scrollBeyondLastLine":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          scrollBeyondLastLine: Boolean(value),
        },
      };
    case "editor.tabSize":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          tabSize: normalizeEditorTabSize(value),
        },
      };
    case "editor.insertSpaces":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          insertSpaces: Boolean(value),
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
    case "results.showRowNumbers":
      return {
        ...settings,
        results: {
          ...settings.results,
          showRowNumbers: Boolean(value),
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
    case "layout.toolWindowDefaults.projectFiles.openOnStartup":
      return withToolWindowDefault(settings, "projectFiles", "openOnStartup", Boolean(value));
    case "layout.toolWindowDefaults.projectFiles.defaultSide":
      return withToolWindowDefault(
        settings,
        "projectFiles",
        "defaultSide",
        normalizeToolWindowDefaultSide(String(value)),
      );
    case "layout.toolWindowDefaults.databaseSchemas.openOnStartup":
      return withToolWindowDefault(
        settings,
        "databaseSchemas",
        "openOnStartup",
        Boolean(value),
      );
    case "layout.toolWindowDefaults.databaseSchemas.defaultSide":
      return withToolWindowDefault(
        settings,
        "databaseSchemas",
        "defaultSide",
        normalizeToolWindowDefaultSide(String(value)),
      );
    case "layout.toolWindowDefaults.searchResults.openOnStartup":
      return withToolWindowDefault(
        settings,
        "searchResults",
        "openOnStartup",
        Boolean(value),
      );
    case "layout.toolWindowDefaults.searchResults.defaultSide":
      return withToolWindowDefault(
        settings,
        "searchResults",
        "defaultSide",
        normalizeToolWindowDefaultSide(String(value)),
      );
    case "layout.toolWindowDefaults.queryHistory.openOnStartup":
      return withToolWindowDefault(
        settings,
        "queryHistory",
        "openOnStartup",
        Boolean(value),
      );
    case "layout.toolWindowDefaults.queryHistory.defaultSide":
      return withToolWindowDefault(
        settings,
        "queryHistory",
        "defaultSide",
        normalizeToolWindowDefaultSide(String(value)),
      );
    case "layout.toolWindowDefaults.snippets.openOnStartup":
      return withToolWindowDefault(
        settings,
        "snippets",
        "openOnStartup",
        Boolean(value),
      );
    case "layout.toolWindowDefaults.snippets.defaultSide":
      return withToolWindowDefault(
        settings,
        "snippets",
        "defaultSide",
        normalizeToolWindowDefaultSide(String(value)),
      );
    case "layout.toolWindowDefaults.diagnosticsLogs.openOnStartup":
      return withToolWindowDefault(
        settings,
        "diagnosticsLogs",
        "openOnStartup",
        Boolean(value),
      );
    case "layout.toolWindowDefaults.diagnosticsLogs.defaultSide":
      return withToolWindowDefault(
        settings,
        "diagnosticsLogs",
        "defaultSide",
        normalizeToolWindowDefaultSide(String(value)),
      );
    case "layout.toolWindowDefaults.storedVariables.openOnStartup":
      return withToolWindowDefault(
        settings,
        "storedVariables",
        "openOnStartup",
        Boolean(value),
      );
    case "layout.toolWindowDefaults.storedVariables.defaultSide":
      return withToolWindowDefault(
        settings,
        "storedVariables",
        "defaultSide",
        normalizeToolWindowDefaultSide(String(value)),
      );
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
    case "project.findReplaceAutoRefresh":
      return {
        ...settings,
        project: {
          ...settings.project,
          findReplaceAutoRefresh: Boolean(value),
        },
      };
    case "queryHistory.enabled":
      return {
        ...settings,
        queryHistory: normalizeQueryHistorySettings({
          ...settings.queryHistory,
          enabled: Boolean(value),
        }),
      };
    case "queryHistory.recordQueryText":
      return {
        ...settings,
        queryHistory: normalizeQueryHistorySettings({
          ...settings.queryHistory,
          recordQueryText: Boolean(value),
        }),
      };
    case "queryHistory.recordResultSnapshots":
      return {
        ...settings,
        queryHistory: normalizeQueryHistorySettings({
          ...settings.queryHistory,
          recordResultSnapshots: Boolean(value),
        }),
      };
    case "queryHistory.snapshotRowLimit":
      return {
        ...settings,
        queryHistory: normalizeQueryHistorySettings({
          ...settings.queryHistory,
          snapshotRowLimit: value,
        }),
      };
    case "queryHistory.recordFailedQueries":
      return {
        ...settings,
        queryHistory: normalizeQueryHistorySettings({
          ...settings.queryHistory,
          recordFailedQueries: Boolean(value),
        }),
      };
    case "queryHistory.maxEntries":
      return {
        ...settings,
        queryHistory: normalizeQueryHistorySettings({
          ...settings.queryHistory,
          maxEntries: value,
        }),
      };
    case "queryHistory.maxAgeDays":
      return {
        ...settings,
        queryHistory: normalizeQueryHistorySettings({
          ...settings.queryHistory,
          maxAgeDays: value,
        }),
      };
    case "diagnostics.debugConsoleLogging":
      return {
        ...settings,
        diagnostics: {
          ...settings.diagnostics,
          debugConsoleLogging: Boolean(value),
        },
      };
    default:
      return settings;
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
  if (obj.version === CURRENT_SETTINGS_VERSION && isRecord(obj.settings)) {
    return normalizeAppSettings(obj.settings as AppSettingsInput);
  }

  if (typeof obj.version === "string") {
    const version = parseSemver(obj.version);
    if (version && version.major > 1) {
      throw new Error(
        `Settings schema ${obj.version} is newer than this DBadger build can read.`,
      );
    }
    return DEFAULT_APP_SETTINGS;
  }

  if (
    (obj.version === 12 ||
      obj.version === 11 ||
      obj.version === 10 ||
      obj.version === 9 ||
      obj.version === 8 ||
      obj.version === 7 ||
      obj.version === 6 ||
      obj.version === 5 ||
      obj.version === 4) &&
    typeof obj.settings === "object" &&
    obj.settings !== null
  ) {
    return normalizeAppSettings(obj.settings as AppSettingsInput);
  }

  if (obj.version === 3 && typeof obj.settings === "object" && obj.settings !== null) {
    return normalizeVersion3AppSettings(obj.settings as AppSettingsInput);
  }

  if (obj.version === 2 && typeof obj.settings === "object" && obj.settings !== null) {
    return normalizeVersion2AppSettings(obj.settings as AppSettingsInput);
  }

  if (obj.version === 1 && typeof obj.settings === "object" && obj.settings !== null) {
    return normalizeLegacyAppSettings(obj.settings as LegacyFlatAppSettings);
  }

  return DEFAULT_APP_SETTINGS;
}

function isLegacyCombinedSettingsFile(data: unknown): boolean {
  return isRecord(data) && typeof data.version === "number";
}

function parseSemver(value: string) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
  if (!match) {
    return null;
  }

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function settingsSaveReasonPayload(options: AppSettingsSaveOptions | undefined) {
  return options?.reason ? { reason: options.reason } : {};
}

function normalizeVersion3AppSettings(settings?: AppSettingsInput): AppSettings {
  const layout = settings?.layout as Record<string, unknown> | undefined;
  const toolWindows = layout?.toolWindows as Record<string, unknown> | undefined;

  function migrateDock(dock: unknown): unknown {
    if (!isRecord(dock) || "width" in dock) {
      return dock;
    }

    const widths = isRecord(dock.widths) ? dock.widths : {};
    const activeId = typeof dock.activeId === "string" ? dock.activeId : undefined;
    const knownIds = new Set([
      "projectFiles",
      "databaseSchemas",
      "searchResults",
      "navigator",
    ]);
    const activeWidth =
      activeId && knownIds.has(activeId) ? widths[activeId] : undefined;
    const { widths: _legacyWidths, ...rest } = dock;
    void _legacyWidths;

    return typeof activeWidth === "number"
      ? { ...rest, width: activeWidth }
      : rest;
  }

  return normalizeAppSettings({
    ...settings,
    layout: {
      ...layout,
      toolWindows: toolWindows
        ? {
            ...toolWindows,
            leftDock: migrateDock(toolWindows.leftDock),
            rightDock: migrateDock(toolWindows.rightDock),
          }
        : toolWindows,
    },
  });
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
      restoreProjectOnLaunch: undefined,
      restoreScratchpadOnLaunch: undefined,
      confirmBeforeClosingDirtyTabs: undefined,
      confirmBeforeClosingWindow: undefined,
      rememberActiveConnection: undefined,
      defaultNewTabConnectionMode: undefined,
      activeConnectionId: undefined,
    },
    editor: {
      wordWrap: settings?.editorWordWrap as EditorWordWrapMode | undefined,
      lineNumbers: undefined,
      renderWhitespace: undefined,
      scrollBeyondLastLine: undefined,
      tabSize: undefined,
      insertSpaces: undefined,
      fontSize: undefined,
      lineHeight: undefined,
      minimap: undefined,
      fontLigatures: undefined,
    },
    results: {
      showColumnTypes: settings?.showColumnTypes as boolean | undefined,
      showRowNumbers: undefined,
      rowLimit: settings?.queryRowLimit as number | undefined,
      initialActivePane: undefined,
      rememberLastOutputFormat: undefined,
      defaultOutputFormats: settings?.defaultResultFormats as
        | Partial<Record<DatabaseKind, QueryResultOutputFormat>>
        | undefined,
    },
    layout: {
      toolWindows: migrateLegacyNavigatorPaneRatio(settings?.navigatorPaneRatio),
      toolWindowDefaults: undefined,
      editorResultsPaneRatio: undefined,
    },
    notifications: undefined,
    project: undefined,
    diagnostics: undefined,
    variables: undefined,
    snippets: undefined,
    activeProjectRootPath: settings?.activeProjectRootPath,
  });
}

function normalizeAppSettings(
  settings?: AppSettingsInput,
): AppSettings {
  const legacyRestoreSessionOnLaunch = normalizeRestoreSessionOnLaunch(
    settings?.workspace?.restoreSessionOnLaunch,
  );
  const restoreProjectOnLaunch = normalizeRestoreProjectOnLaunch(
    settings?.workspace?.restoreProjectOnLaunch,
    legacyRestoreSessionOnLaunch,
  );
  const restoreScratchpadOnLaunch = normalizeRestoreScratchpadOnLaunch(
    settings?.workspace?.restoreScratchpadOnLaunch,
    legacyRestoreSessionOnLaunch,
  );
  const toolWindowDefaults = normalizeToolWindowDefaults(
    settings?.layout?.toolWindowDefaults,
  );

  return {
    workspace: {
      tabSwitchingMode: normalizeTabSwitchingMode(
        settings?.workspace?.tabSwitchingMode,
      ),
      scratchpadSession: normalizeScratchpadSession(
        settings?.workspace?.scratchpadSession,
      ),
      restoreProjectOnLaunch,
      restoreScratchpadOnLaunch,
      confirmBeforeClosingDirtyTabs: normalizeConfirmBeforeClosingDirtyTabs(
        settings?.workspace?.confirmBeforeClosingDirtyTabs,
      ),
      confirmBeforeClosingWindow: normalizeConfirmBeforeClosingWindow(
        settings?.workspace?.confirmBeforeClosingWindow,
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
      lineNumbers: normalizeEditorLineNumbers(settings?.editor?.lineNumbers),
      renderWhitespace: normalizeEditorRenderWhitespace(
        settings?.editor?.renderWhitespace,
      ),
      scrollBeyondLastLine: normalizeEditorScrollBeyondLastLine(
        settings?.editor?.scrollBeyondLastLine,
      ),
      tabSize: normalizeEditorTabSize(settings?.editor?.tabSize),
      insertSpaces: normalizeEditorInsertSpaces(settings?.editor?.insertSpaces),
      fontSize: normalizeEditorFontSize(settings?.editor?.fontSize),
      lineHeight: normalizeEditorLineHeight(settings?.editor?.lineHeight),
      minimap: normalizeEditorMinimap(settings?.editor?.minimap),
      fontLigatures: normalizeEditorFontLigatures(settings?.editor?.fontLigatures),
    },
    results: {
      showColumnTypes: normalizeShowColumnTypes(
        settings?.results?.showColumnTypes,
      ),
      showRowNumbers: normalizeShowRowNumbers(settings?.results?.showRowNumbers),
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
      toolWindows: normalizeToolWindowLayoutState(
        settings?.layout?.toolWindows,
        toolWindowDefaults,
      ),
      toolWindowDefaults,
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
      findReplaceAutoRefresh: normalizeFindReplaceAutoRefresh(
        settings?.project?.findReplaceAutoRefresh,
      ),
      expandedPaths: normalizeExpandedPaths(settings?.project?.expandedPaths),
    },
    queryHistory: normalizeQueryHistorySettings(settings?.queryHistory),
    diagnostics: {
      debugConsoleLogging: normalizeDebugConsoleLogging(
        settings?.diagnostics?.debugConsoleLogging,
      ),
    },
    variables: normalizeStoredVariablesSettings(settings?.variables),
    snippets: normalizeSnippetSettings(settings?.snippets),
    recentFiles: normalizeRecentFiles(settings?.recentFiles),
    recentProjects: normalizeRecentProjects(settings?.recentProjects),
    activeProjectRootPath: normalizeProjectRootPath(settings?.activeProjectRootPath),
  };
}

function normalizeTabSwitchingMode(value: unknown): TabSwitchingMode {
  return value === "lastViewed" ? value : DEFAULT_APP_SETTINGS.workspace.tabSwitchingMode;
}

function normalizeEditorWordWrap(value: unknown): EditorWordWrapMode {
  return value === "on" ? value : DEFAULT_APP_SETTINGS.editor.wordWrap;
}

function normalizeEditorRenderWhitespace(value: unknown): EditorRenderWhitespaceMode {
  return value === "none" ||
    value === "selection" ||
    value === "boundary" ||
    value === "all"
    ? value
    : DEFAULT_APP_SETTINGS.editor.renderWhitespace;
}

function normalizeRestoreSessionOnLaunch(value: unknown): boolean {
  return typeof value === "boolean" ? value : true;
}

function normalizeRestoreProjectOnLaunch(
  value: unknown,
  legacyRestoreSessionOnLaunch: boolean,
): boolean {
  return typeof value === "boolean"
    ? value
    : legacyRestoreSessionOnLaunch;
}

function normalizeRestoreScratchpadOnLaunch(
  value: unknown,
  legacyRestoreSessionOnLaunch: boolean,
): boolean {
  return typeof value === "boolean"
    ? value
    : legacyRestoreSessionOnLaunch;
}

function normalizeConfirmBeforeClosingDirtyTabs(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.workspace.confirmBeforeClosingDirtyTabs;
}

function normalizeConfirmBeforeClosingWindow(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.workspace.confirmBeforeClosingWindow;
}

function normalizeRememberActiveConnection(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.workspace.rememberActiveConnection;
}

function normalizeDefaultNewTabConnectionMode(value: unknown): DefaultNewTabConnectionMode {
  return value === "none" ? value : DEFAULT_APP_SETTINGS.workspace.defaultNewTabConnectionMode;
}

function normalizeShowColumnTypes(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.results.showColumnTypes;
}

function normalizeShowRowNumbers(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.results.showRowNumbers;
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

function normalizeEditorLineNumbers(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.editor.lineNumbers;
}

function normalizeEditorScrollBeyondLastLine(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.editor.scrollBeyondLastLine;
}

function normalizeEditorTabSize(value: unknown): number {
  return normalizeIntegerInRange(value, 1, 8, DEFAULT_APP_SETTINGS.editor.tabSize);
}

function normalizeEditorInsertSpaces(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.editor.insertSpaces;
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

function normalizeResultsInitialActivePane(value: unknown): ResultsInitialActivePane {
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

function normalizeAppColorScheme(value: unknown): AppColorScheme {
  return typeof value === "string" && isAppColorScheme(value)
    ? value
    : DEFAULT_APP_SETTINGS.appearance.appColorScheme;
}

function normalizeEditorColorScheme(
  value: unknown,
): EditorColorScheme {
  return typeof value === "string" && isEditorColorScheme(value)
    ? value
    : DEFAULT_APP_SETTINGS.appearance.editorColorScheme;
}

function normalizeShowHiddenFiles(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.project.showHiddenFiles;
}

function normalizeProjectFileFilterMode(
  value: unknown,
): ProjectFileFilterMode {
  return value === "queryFiles" ? value : DEFAULT_APP_SETTINGS.project.fileFilterMode;
}

function normalizeRestoreExpandedFolders(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.project.restoreExpandedFolders;
}

function normalizeFindReplaceAutoRefresh(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.project.findReplaceAutoRefresh;
}

function normalizeDebugConsoleLogging(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_APP_SETTINGS.diagnostics.debugConsoleLogging;
}

function normalizeStoredVariablesSettings(value: unknown): AppSettings["variables"] {
  const input = isRecord(value) ? value : {};

  return {
    app: normalizeVariables(input.app, "app"),
  };
}

function normalizeSnippetSettings(value: unknown): AppSettings["snippets"] {
  const input = isRecord(value) ? value : {};

  return {
    app: normalizeSnippets(input.app),
  };
}

function getStoredSettingsVersion(data: unknown): number | string | undefined {
  if (typeof data !== "object" || data === null) {
    return undefined;
  }

  const version = (data as Record<string, unknown>).version;
  return typeof version === "number" || typeof version === "string"
    ? version
    : undefined;
}

function normalizeToolWindowDefaultSide(value: string | undefined): ToolWindowSide {
  return value === "right"
    ? value
    : DEFAULT_TOOL_WINDOW_DEFAULTS.projectFiles.defaultSide;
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

function normalizeRecentFiles(value: unknown): RecentFileEntry[] {
  return normalizeRecentEntries(value);
}

function normalizeRecentProjects(value: unknown): RecentProjectEntry[] {
  return normalizeRecentEntries(value);
}

function normalizeRecentEntries<T extends { path: string; name: string; lastOpenedAt: string }>(
  value: unknown,
): T[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const deduped = new Map<string, T>();

  for (const entry of value) {
    const normalized = normalizeRecentEntry(entry);

    if (!normalized) {
      continue;
    }

    const previous = deduped.get(normalized.path);

    if (
      !previous ||
      Date.parse(normalized.lastOpenedAt) >= Date.parse(previous.lastOpenedAt)
    ) {
      deduped.set(normalized.path, normalized as T);
    }
  }

  return Array.from(deduped.values())
    .sort((left, right) => Date.parse(right.lastOpenedAt) - Date.parse(left.lastOpenedAt))
    .slice(0, MAX_RECENT_ITEMS);
}

function normalizeRecentEntry(value: unknown) {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const entry = value as Record<string, unknown>;
  const path = normalizeOptionalNonEmptyString(entry.path);
  const name = normalizeOptionalNonEmptyString(entry.name);
  const lastOpenedAt = normalizeRecentTimestamp(entry.lastOpenedAt);

  if (!path || !name || !lastOpenedAt) {
    return null;
  }

  return {
    path,
    name,
    lastOpenedAt,
  };
}

function normalizeRecentTimestamp(value: unknown) {
  if (typeof value !== "string" || value.length === 0) {
    return null;
  }

  return Number.isNaN(Date.parse(value)) ? null : value;
}

function recordRecentEntry<T extends { path: string; name: string; lastOpenedAt: string }>(
  entries: T[],
  entry: { path: string; name: string; lastOpenedAt?: string },
): T[] {
  const nextEntry = {
    path: entry.path,
    name: entry.name,
    lastOpenedAt: entry.lastOpenedAt ?? new Date().toISOString(),
  } as T;

  return normalizeRecentEntries<T>([
    nextEntry,
    ...entries.filter((existingEntry) => existingEntry.path !== entry.path),
  ]);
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

function withToolWindowDefault<K extends keyof ToolWindowDefaults[ToolWindowId]>(
  settings: AppSettings,
  id: ToolWindowId,
  key: K,
  value: ToolWindowDefaults[ToolWindowId][K],
): AppSettings {
  return {
    ...settings,
    layout: {
      ...settings.layout,
      toolWindowDefaults: {
        ...settings.layout.toolWindowDefaults,
        [id]: {
          ...settings.layout.toolWindowDefaults[id],
          [key]: value,
        },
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
    ...(isDatabaseKind(obj.databaseKind) ? { databaseKind: obj.databaseKind } : {}),
    query: typeof obj.query === "string" ? obj.query : "",
    variables: normalizeVariables(obj.variables, "tab"),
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
