import {
  BaseDirectory,
  exists,
  mkdir,
  readTextFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";

import type {
  AppSettings,
  EditorWordWrapMode,
  StoredAppSettings,
  TabSwitchingMode,
} from "../types";

const STORAGE_DIR = "dbadger";
const SETTINGS_FILE = `${STORAGE_DIR}/settings.json`;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  tabSwitchingMode: "cycle",
  editorWordWrap: "off",
  showColumnTypes: true,
  queryRowLimit: 1000,
  navigatorPaneRatio: 0.175,
  activeProjectRootPath: undefined,
};

const EMPTY_STORE: StoredAppSettings = {
  version: 1,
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
  if (!isValidStoredSettings(parsed)) {
    return DEFAULT_APP_SETTINGS;
  }
  return normalizeAppSettings((parsed as StoredAppSettings).settings);
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  await ensureStorageDir();
  const payload: StoredAppSettings = {
    version: 1,
    settings,
  };

  await writeTextFile(SETTINGS_FILE, JSON.stringify(payload, null, 2), {
    baseDir: BaseDirectory.AppConfig,
  });
}

async function ensureStorageDir() {
  await mkdir(STORAGE_DIR, {
    baseDir: BaseDirectory.AppConfig,
    recursive: true,
  });
}

function isValidStoredSettings(data: unknown): data is StoredAppSettings {
  if (typeof data !== "object" || data === null) return false;
  const obj = data as Record<string, unknown>;
  if (obj.version !== 1) return false;
  return typeof obj.settings === "object" && obj.settings !== null;
}

function normalizeAppSettings(
  settings?: Partial<AppSettings>,
): AppSettings {
  return {
    tabSwitchingMode: normalizeTabSwitchingMode(settings?.tabSwitchingMode),
    editorWordWrap: normalizeEditorWordWrap(settings?.editorWordWrap),
    showColumnTypes: normalizeShowColumnTypes(settings?.showColumnTypes),
    queryRowLimit: normalizeQueryRowLimit(settings?.queryRowLimit),
    navigatorPaneRatio: normalizeNavigatorPaneRatio(settings?.navigatorPaneRatio),
    activeProjectRootPath: normalizeProjectRootPath(settings?.activeProjectRootPath),
  };
}

function normalizeTabSwitchingMode(
  value: string | undefined,
): TabSwitchingMode {
  return value === "lastViewed" ? value : DEFAULT_APP_SETTINGS.tabSwitchingMode;
}

function normalizeEditorWordWrap(
  value: string | undefined,
): EditorWordWrapMode {
  return value === "on" ? value : DEFAULT_APP_SETTINGS.editorWordWrap;
}

function normalizeShowColumnTypes(value: unknown): boolean {
  return typeof value === "boolean" ? value : DEFAULT_APP_SETTINGS.showColumnTypes;
}

function normalizeQueryRowLimit(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  return DEFAULT_APP_SETTINGS.queryRowLimit;
}

function normalizeNavigatorPaneRatio(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(Math.max(value, 0.175), 0.34);
  }
  return DEFAULT_APP_SETTINGS.navigatorPaneRatio;
}

function normalizeProjectRootPath(
  value: string | undefined,
): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
