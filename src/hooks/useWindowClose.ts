import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useEffectEvent, useState } from "react";

import type {
  WindowCloseConfirmAction,
  WindowCloseConfirmMode,
} from "../components/WindowCloseConfirmDialog";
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
  const [windowCloseConfirmAction, setWindowCloseConfirmAction] =
    useState<WindowCloseConfirmAction>("close");
  const [closingWindow, setClosingWindow] = useState(false);

  const finishWindowAction = useCallback(async (action: WindowCloseConfirmAction) => {
    setClosingWindow(true);

    try {
      if (action === "reload") {
        globalThis.location.reload();
        return;
      }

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
      await finishWindowAction(windowCloseConfirmAction);
    } finally {
      setClosingWindow(false);
    }
  }, [
    finishWindowAction,
    persistScratchpads,
    saveDirtyFileTabs,
    windowCloseConfirmAction,
  ]);

  const handleWindowCloseDiscard = useCallback(async () => {
    setClosingWindow(true);

    try {
      const preserved = await persistScratchpads();

      if (!preserved) {
        return;
      }

      setWindowCloseConfirmMode(null);
      await finishWindowAction(windowCloseConfirmAction);
    } finally {
      setClosingWindow(false);
    }
  }, [finishWindowAction, persistScratchpads, windowCloseConfirmAction]);

  const handleWindowCloseCancel = useCallback(() => {
    if (closingWindow) {
      return;
    }

    setWindowCloseConfirmMode(null);
  }, [closingWindow]);

  const requestControlledWindowAction = useCallback(async (
    action: WindowCloseConfirmAction,
  ) => {
    if (closingWindow) {
      return;
    }

    setWindowCloseConfirmAction(action);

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

    await finishWindowAction(action);
  }, [
    closingWindow,
    dirtyFileTabs.length,
    finishWindowAction,
    persistScratchpads,
    settings.workspace.confirmBeforeClosingDirtyTabs,
    settings.workspace.confirmBeforeClosingWindow,
  ]);

  const handleWindowCloseRequested = useEffectEvent(async () => {
    await requestControlledWindowAction("close");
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
    windowCloseConfirmAction,
    windowCloseConfirmMode,
    handleControlledClose() {
      void requestControlledWindowAction("close");
    },
    handleControlledReload() {
      void requestControlledWindowAction("reload");
    },
    handleWindowCloseSave,
    handleWindowCloseDiscard,
    handleWindowCloseCancel,
    requestControlledClose() {
      return requestControlledWindowAction("close");
    },
    requestControlledReload() {
      return requestControlledWindowAction("reload");
    },
  };
}
