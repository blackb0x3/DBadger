import { useState } from "react";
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

  async function loadSettings(): Promise<AppSettings> {
    return loadAppSettings();
  }

  function applySettings(loaded: AppSettings) {
    setSettings(loaded);
  }

  async function persistSettings(nextSettings: AppSettings) {
    setSavingSettings(true);

    try {
      await saveAppSettings(nextSettings);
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
  }

  async function saveSettings(nextSettings: AppSettings) {
    try {
      await persistSettings(nextSettings);
      return true;
    } catch {
      return false;
    }
  }

  function handleUpdateSettings(patch: AppSettingsPatch) {
    void (async () => {
      try {
        await persistSettings(applyAppSettingsPatch(settings, patch));
      } catch {
        return;
      }
    })();
  }

  function handleResetSettings() {
    void (async () => {
      try {
        await persistSettings(makeResetAppSettings(settings.activeProjectRootPath));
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
    handleUpdateSettings,
    handleResetSettings,
  };
}
