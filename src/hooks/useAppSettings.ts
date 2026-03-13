import { useState } from "react";
import { DEFAULT_APP_SETTINGS, loadAppSettings, saveAppSettings } from "../lib/settings";
import type { AppSettings, AppToast } from "../types";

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
        message:
          error instanceof Error ? error.message : "Unable to save settings.",
      });
      throw error;
    } finally {
      setSavingSettings(false);
    }
  }

  function handleUpdateSettings(patch: Partial<AppSettings>) {
    void (async () => {
      try {
        await persistSettings({
          ...settings,
          ...patch,
        });
      } catch {
        return;
      }
    })();
  }

  function handleResetSettings() {
    void (async () => {
      try {
        await persistSettings({
          ...DEFAULT_APP_SETTINGS,
          activeProjectRootPath: settings.activeProjectRootPath,
        });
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
    handleUpdateSettings,
    handleResetSettings,
  };
}
