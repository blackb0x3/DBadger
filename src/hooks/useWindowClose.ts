import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useEffectEvent, useState } from "react";

import type { WindowCloseConfirmMode } from "../components/WindowCloseConfirmDialog";
import type { AppSettings, QueryTab } from "../types";

interface UseWindowCloseOptions {
  dirtyFileTabs: QueryTab[];
  settings: AppSettings;
  saveDirtyFileTabs: () => Promise<boolean>;
  persistScratchpads: () => Promise<boolean>;
}

export function useWindowClose({
  dirtyFileTabs,
  settings,
  saveDirtyFileTabs,
  persistScratchpads,
}: UseWindowCloseOptions) {
  const [windowCloseConfirmMode, setWindowCloseConfirmMode] =
    useState<WindowCloseConfirmMode | null>(null);
  const [closingWindow, setClosingWindow] = useState(false);

  const finishWindowClose = useCallback(async () => {
    setClosingWindow(true);

    try {
      await getCurrentWindow().destroy();
    } finally {
      setClosingWindow(false);
    }
  }, []);

  const handleWindowCloseSave = useCallback(async () => {
    setClosingWindow(true);

    try {
      const saved = await saveDirtyFileTabs();

      if (!saved) {
        return;
      }

      const preserved = await persistScratchpads();

      if (!preserved) {
        return;
      }

      setWindowCloseConfirmMode(null);
      await finishWindowClose();
    } finally {
      setClosingWindow(false);
    }
  }, [finishWindowClose, persistScratchpads, saveDirtyFileTabs]);

  const handleWindowCloseDiscard = useCallback(async () => {
    setClosingWindow(true);

    try {
      const preserved = await persistScratchpads();

      if (!preserved) {
        return;
      }

      setWindowCloseConfirmMode(null);
      await finishWindowClose();
    } finally {
      setClosingWindow(false);
    }
  }, [finishWindowClose, persistScratchpads]);

  const handleWindowCloseCancel = useCallback(() => {
    if (closingWindow) {
      return;
    }

    setWindowCloseConfirmMode(null);
  }, [closingWindow]);

  const requestControlledClose = useCallback(async () => {
    if (closingWindow) {
      return;
    }

    const hasDirtyFiles = dirtyFileTabs.length > 0;

    if (hasDirtyFiles && settings.workspace.confirmBeforeClosingDirtyTabs) {
      setWindowCloseConfirmMode("unsavedChanges");
      return;
    }

    if (settings.workspace.confirmBeforeClosingWindow) {
      setWindowCloseConfirmMode("confirmClose");
      return;
    }

    const preserved = await persistScratchpads();

    if (!preserved) {
      return;
    }

    await finishWindowClose();
  }, [
    closingWindow,
    dirtyFileTabs.length,
    finishWindowClose,
    persistScratchpads,
    settings.workspace.confirmBeforeClosingDirtyTabs,
    settings.workspace.confirmBeforeClosingWindow,
  ]);

  const handleWindowCloseRequested = useEffectEvent(async () => {
    await requestControlledClose();
  });

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    void (async () => {
      unlisten = await getCurrentWindow().onCloseRequested(async (event) => {
        event.preventDefault();
        void handleWindowCloseRequested();
      });
    })();

    return () => {
      unlisten?.();
    };
  }, []);

  return {
    closingWindow,
    windowCloseConfirmMode,
    handleControlledClose() {
      void requestControlledClose();
    },
    handleWindowCloseSave,
    handleWindowCloseDiscard,
    handleWindowCloseCancel,
    requestControlledClose,
  };
}
