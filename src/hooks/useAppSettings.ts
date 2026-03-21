import { useCallback, useRef, useState } from "react";
import {
  applyAppSettingsPatch,
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  makeResetAppSettings,
  saveAppSettings,
  type AppSettingsPatch,
} from "../lib/settings";
import { extractErrorMessage, type AppSettings, type AppToast } from "../types";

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

  const persistSettings = useCallback(async (nextSettings: AppSettings) => {
    setSavingSettings(true);

    try {
      await saveAppSettings(nextSettings);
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

  async function saveSettings(nextSettings: AppSettings) {
    return enqueueSettingsUpdate(() => nextSettings);
  }

  const enqueueSettingsUpdate = useCallback(
    async (updater: (current: AppSettings) => AppSettings) => {
      const task = saveQueueRef.current.then(async () => {
        await persistSettings(updater(settingsRef.current));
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

  const saveSettingsPatch = useCallback(async (patch: AppSettingsPatch) => {
    return enqueueSettingsUpdate((current) => applyAppSettingsPatch(current, patch));
  }, [enqueueSettingsUpdate]);

  const saveSettingsTransform = useCallback(
    async (transform: (current: AppSettings) => AppSettings) => {
      return enqueueSettingsUpdate(transform);
    },
    [enqueueSettingsUpdate],
  );

  const handleUpdateSettings = useCallback((patch: AppSettingsPatch) => {
    void (async () => {
      await saveSettingsPatch(patch);
    })();
  }, [saveSettingsPatch]);

  const handleTransformSettings = useCallback(
    (transform: (current: AppSettings) => AppSettings) => {
      void (async () => {
        await saveSettingsTransform(transform);
      })();
    },
    [saveSettingsTransform],
  );

  function handleResetSettings() {
    void (async () => {
      const saved = await enqueueSettingsUpdate((current) =>
        makeResetAppSettings({
          activeProjectRootPath: current.activeProjectRootPath,
          activeConnectionId: current.workspace.activeConnectionId,
          expandedPaths: current.project.expandedPaths,
        }),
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
    saveSettings,
    saveSettingsPatch,
    saveSettingsTransform,
    handleUpdateSettings,
    handleTransformSettings,
    handleResetSettings,
  };
}
