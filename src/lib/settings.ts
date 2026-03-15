import {
  BaseDirectory,
  exists,
  mkdir,
  readTextFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";

import type {
  AppSettings,
  AppSettingsPath,
  EditorWordWrapMode,
  ScratchpadSession,
  ScratchpadTabSnapshot,
  StoredAppSettings,
  TabSwitchingMode,
} from "../types";

const STORAGE_DIR = "dbadger";
const SETTINGS_FILE = `${STORAGE_DIR}/settings.json`;

interface LegacyFlatAppSettings {
  tabSwitchingMode?: string;
  editorWordWrap?: string;
  showColumnTypes?: unknown;
  queryRowLimit?: unknown;
  navigatorPaneRatio?: unknown;
  activeProjectRootPath?: string;
}

export interface AppSettingsPatch {
  workspace?: Partial<AppSettings["workspace"]>;
  editor?: Partial<AppSettings["editor"]>;
  results?: Partial<AppSettings["results"]>;
  layout?: Partial<AppSettings["layout"]>;
  activeProjectRootPath?: string;
}

interface AppSettingsInput {
  workspace?: Partial<AppSettings["workspace"]>;
  editor?: Partial<AppSettings["editor"]>;
  results?: Partial<AppSettings["results"]>;
  layout?: Partial<AppSettings["layout"]>;
  activeProjectRootPath?: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  workspace: {
    tabSwitchingMode: "cycle",
    scratchpadSession: {
      tabs: [],
    },
  },
  editor: {
    wordWrap: "off",
  },
  results: {
    showColumnTypes: true,
    rowLimit: 1000,
  },
  layout: {
    navigatorPaneRatio: 0.175,
  },
  activeProjectRootPath: undefined,
};

const EMPTY_STORE: StoredAppSettings = {
  version: 2,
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
    version: 2,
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
    },
    layout: {
      ...current.layout,
      ...patch.layout,
    },
    activeProjectRootPath:
      "activeProjectRootPath" in patch
        ? patch.activeProjectRootPath
        : current.activeProjectRootPath,
  };

  return normalizeAppSettings(next);
}

export function makeResetAppSettings(
  activeProjectRootPath?: string,
): AppSettings {
  return {
    ...DEFAULT_APP_SETTINGS,
    workspace: { ...DEFAULT_APP_SETTINGS.workspace },
    editor: { ...DEFAULT_APP_SETTINGS.editor },
    results: { ...DEFAULT_APP_SETTINGS.results },
    layout: { ...DEFAULT_APP_SETTINGS.layout },
    activeProjectRootPath,
  };
}

export function getAppSettingValue(
  settings: AppSettings,
  path: AppSettingsPath,
): boolean | number | string {
  switch (path) {
    case "workspace.tabSwitchingMode":
      return settings.workspace.tabSwitchingMode;
    case "editor.wordWrap":
      return settings.editor.wordWrap;
    case "results.showColumnTypes":
      return settings.results.showColumnTypes;
    case "results.rowLimit":
      return settings.results.rowLimit;
    case "layout.navigatorPaneRatio":
      return settings.layout.navigatorPaneRatio;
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
    case "editor.wordWrap":
      return {
        ...settings,
        editor: {
          ...settings.editor,
          wordWrap: normalizeEditorWordWrap(String(value)),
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
    case "layout.navigatorPaneRatio":
      return {
        ...settings,
        layout: {
          ...settings.layout,
          navigatorPaneRatio: normalizeNavigatorPaneRatio(value),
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
  if (obj.version === 2 && typeof obj.settings === "object" && obj.settings !== null) {
    return normalizeAppSettings(obj.settings as AppSettingsInput);
  }

  if (obj.version === 1 && typeof obj.settings === "object" && obj.settings !== null) {
    return normalizeLegacyAppSettings(obj.settings as LegacyFlatAppSettings);
  }

  return DEFAULT_APP_SETTINGS;
}

function normalizeLegacyAppSettings(settings?: LegacyFlatAppSettings): AppSettings {
  return normalizeAppSettings({
    workspace: {
      tabSwitchingMode: settings?.tabSwitchingMode as TabSwitchingMode | undefined,
    },
    editor: {
      wordWrap: settings?.editorWordWrap as EditorWordWrapMode | undefined,
    },
    results: {
      showColumnTypes: settings?.showColumnTypes as boolean | undefined,
      rowLimit: settings?.queryRowLimit as number | undefined,
    },
    layout: {
      navigatorPaneRatio: settings?.navigatorPaneRatio as number | undefined,
    },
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
    },
    editor: {
      wordWrap: normalizeEditorWordWrap(settings?.editor?.wordWrap),
    },
    results: {
      showColumnTypes: normalizeShowColumnTypes(
        settings?.results?.showColumnTypes,
      ),
      rowLimit: normalizeQueryRowLimit(settings?.results?.rowLimit),
    },
    layout: {
      navigatorPaneRatio: normalizeNavigatorPaneRatio(
        settings?.layout?.navigatorPaneRatio,
      ),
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

function normalizeShowColumnTypes(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.results.showColumnTypes;
}

function normalizeQueryRowLimit(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  return DEFAULT_APP_SETTINGS.results.rowLimit;
}

function normalizeNavigatorPaneRatio(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(Math.max(value, 0.175), 0.34);
  }
  return DEFAULT_APP_SETTINGS.layout.navigatorPaneRatio;
}

function normalizeProjectRootPath(
  value: string | undefined,
): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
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
