import { useCallback, useRef, useState } from "react";
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  makeResetAppSettings,
  saveAppSnippetsStore,
  saveAppVariablesStore,
  saveLayoutState,
  savePreferencesSettings,
  saveQueryHistoryStore,
  saveSessionState,
  type AppSettingsSaveOptions,
} from "../lib/settings";
import {
  extractErrorMessage,
  type AppSettings,
  type AppToast,
  type QueryHistorySettings,
  type QuerySnippet,
  type StoredVariable,
  type ToolWindowLayoutState,
} from "../types";

type SettingsUpdater = (current: AppSettings) => AppSettings;
type DomainPersist = (
  settings: AppSettings,
  options?: AppSettingsSaveOptions,
) => Promise<void>;

export function useAppSettings(pushToast: (toast: Omit<AppToast, "id">) => void) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const settingsRef = useRef(DEFAULT_APP_SETTINGS);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  async function loadSettings(): Promise<AppSettings> {
    return loadAppSettings();
  }

  function applySettings(loaded: AppSettings) {
    settingsRef.current = loaded;
    setSettings(loaded);
  }

  const persistSettings = useCallback(async (
    nextSettings: AppSettings,
    persist: DomainPersist,
    options?: AppSettingsSaveOptions,
  ) => {
    setSavingSettings(true);

    try {
      await persist(nextSettings, options);
      settingsRef.current = nextSettings;
      setSettings(nextSettings);
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not save settings",
        message: extractErrorMessage(error),
      });
      throw error;
    } finally {
      setSavingSettings(false);
    }
  }, [pushToast]);

  const enqueueSettingsUpdate = useCallback(
    async (
      updater: SettingsUpdater,
      persist: DomainPersist,
      options?: AppSettingsSaveOptions,
    ) => {
      const task = saveQueueRef.current.then(async () => {
        await persistSettings(updater(settingsRef.current), persist, options);
      });

      saveQueueRef.current = task.catch(() => undefined);

      try {
        await task;
        return true;
      } catch {
        return false;
      }
    },
    [persistSettings],
  );

  const savePreferences = useCallback(async (
    nextSettings: AppSettings,
    options?: AppSettingsSaveOptions,
  ) => {
    return enqueueSettingsUpdate(
      (current) => mergePreferenceSettings(current, nextSettings),
      savePreferencesSettings,
      options,
    );
  }, [enqueueSettingsUpdate]);

  const savePreferencesTransform = useCallback(async (
    transform: SettingsUpdater,
    options?: AppSettingsSaveOptions,
  ) => {
    return enqueueSettingsUpdate(
      (current) => mergePreferenceSettings(current, transform(current)),
      savePreferencesSettings,
      options,
    );
  }, [enqueueSettingsUpdate]);

  const saveSessionTransform = useCallback(async (
    transform: SettingsUpdater,
    options?: AppSettingsSaveOptions,
  ) => {
    return enqueueSettingsUpdate(transform, saveSessionState, options);
  }, [enqueueSettingsUpdate]);

  const saveLayoutTransform = useCallback(async (
    transform: SettingsUpdater,
    options?: AppSettingsSaveOptions,
  ) => {
    return enqueueSettingsUpdate(transform, saveLayoutState, options);
  }, [enqueueSettingsUpdate]);

  const saveQueryHistory = useCallback(async (
    transform: (current: QueryHistorySettings) => QueryHistorySettings,
    options?: AppSettingsSaveOptions,
  ) => {
    return enqueueSettingsUpdate(
      (current) => ({
        ...current,
        queryHistory: transform(current.queryHistory),
      }),
      saveQueryHistoryStore,
      options,
    );
  }, [enqueueSettingsUpdate]);

  const saveAppSnippets = useCallback(async (
    appSnippets: QuerySnippet[],
    options?: AppSettingsSaveOptions,
  ) => {
    return enqueueSettingsUpdate(
      (current) => ({
        ...current,
        snippets: {
          ...current.snippets,
          app: appSnippets,
        },
      }),
      saveAppSnippetsStore,
      options,
    );
  }, [enqueueSettingsUpdate]);

  const saveAppVariables = useCallback(async (
    appVariables: StoredVariable[],
    options?: AppSettingsSaveOptions,
  ) => {
    return enqueueSettingsUpdate(
      (current) => ({
        ...current,
        variables: {
          ...current.variables,
          app: appVariables,
        },
      }),
      saveAppVariablesStore,
      options,
    );
  }, [enqueueSettingsUpdate]);

  const saveToolWindowLayout = useCallback(async (
    toolWindows: ToolWindowLayoutState,
  ) => {
    return saveLayoutTransform((current) => ({
      ...current,
      layout: {
        ...current.layout,
        toolWindows,
      },
    }), { reason: "layout" });
  }, [saveLayoutTransform]);

  function handleResetSettings() {
    void (async () => {
      const saved = await enqueueSettingsUpdate((current) =>
        makeResetAppSettings(current),
        savePreferencesSettings,
        { reason: "settings" },
      );

      if (!saved) {
        return;
      }

        pushToast({
          tone: "success",
          title: "Settings reset",
          message: "Workspace preferences returned to their default values.",
        });
    })();
  }

  return {
    settings,
    savingSettings,
    loadSettings,
    applySettings,
    savePreferences,
    savePreferencesTransform,
    saveSessionTransform,
    saveLayoutTransform,
    saveQueryHistory,
    saveAppSnippets,
    saveAppVariables,
    saveToolWindowLayout,
    handleResetSettings,
  };
}

function mergePreferenceSettings(
  current: AppSettings,
  next: AppSettings,
): AppSettings {
  return {
    ...current,
    workspace: {
      ...current.workspace,
      tabSwitchingMode: next.workspace.tabSwitchingMode,
      restoreProjectOnLaunch: next.workspace.restoreProjectOnLaunch,
      restoreScratchpadOnLaunch: next.workspace.restoreScratchpadOnLaunch,
      confirmBeforeClosingDirtyTabs: next.workspace.confirmBeforeClosingDirtyTabs,
      confirmBeforeClosingWindow: next.workspace.confirmBeforeClosingWindow,
      rememberActiveConnection: next.workspace.rememberActiveConnection,
      defaultNewTabConnectionMode: next.workspace.defaultNewTabConnectionMode,
    },
    editor: { ...next.editor },
    results: {
      ...next.results,
      defaultOutputFormats: { ...next.results.defaultOutputFormats },
    },
    layout: {
      ...current.layout,
      toolWindowDefaults: { ...next.layout.toolWindowDefaults },
      editorResultsPaneRatio: next.layout.editorResultsPaneRatio,
    },
    notifications: { ...next.notifications },
    appearance: { ...next.appearance },
    project: {
      ...current.project,
      showHiddenFiles: next.project.showHiddenFiles,
      fileFilterMode: next.project.fileFilterMode,
      restoreExpandedFolders: next.project.restoreExpandedFolders,
      findReplaceAutoRefresh: next.project.findReplaceAutoRefresh,
    },
    queryHistory: {
      ...next.queryHistory,
      entries: current.queryHistory.entries,
    },
    diagnostics: { ...next.diagnostics },
  };
}
