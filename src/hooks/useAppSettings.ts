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
    try {
      await persistSettings(nextSettings);
      return true;
    } catch {
      return false;
    }
  }

  const saveSettingsPatch = useCallback(async (patch: AppSettingsPatch) => {
    try {
      await persistSettings(applyAppSettingsPatch(settingsRef.current, patch));
      return true;
    } catch {
      return false;
    }
  }, [persistSettings]);

  const handleUpdateSettings = useCallback((patch: AppSettingsPatch) => {
    void (async () => {
      await saveSettingsPatch(patch);
    })();
  }, [saveSettingsPatch]);

  function handleResetSettings() {
    void (async () => {
      try {
        await persistSettings(
          makeResetAppSettings({
            activeProjectRootPath: settingsRef.current.activeProjectRootPath,
            activeConnectionId: settingsRef.current.workspace.activeConnectionId,
            expandedPaths: settingsRef.current.project.expandedPaths,
          }),
        );
        pushToast({
          tone: "success",
          title: "Settings reset",
          message: "Workspace preferences returned to their default values.",
        });
      } catch {
        return;
      }
    })();
  }

  return {
    settings,
    savingSettings,
    loadSettings,
    applySettings,
    saveSettings,
    saveSettingsPatch,
    handleUpdateSettings,
    handleResetSettings,
  };
}
