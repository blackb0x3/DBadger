import { useCallback, useRef } from "react";
import { join } from "@tauri-apps/api/path";
import { message } from "@tauri-apps/plugin-dialog";
import {
  getDefaultQueryFileExtensionForQueryTab,
  isFileQueryTab,
  isQueryTabDirty,
  makeFileQueryTab,
  shouldConfirmBeforeClosingQueryTab,
} from "../lib/query";
import {
  pickQueryFile,
  promptSaveQueryFile,
  readQueryFile,
  writeQueryFile,
} from "../lib/projectFiles";
import { logger } from "../lib/logger";
import type {
  AppSettings,
  AppToast,
  EditorNavigationTarget,
  QueryTab,
} from "../types";
import { extractErrorMessage } from "../types";

export function useFileOperations(
  tabs: QueryTab[],
  activeTab: QueryTab | undefined,
  projectRootPath: string | undefined,
  activeConnectionId: string | undefined,
  settings: AppSettings,
  pushToast: (toast: Omit<AppToast, "id">) => void,
  setTabs: React.Dispatch<React.SetStateAction<QueryTab[]>>,
  setActiveTabId: (id: string) => void,
  callbacks?: {
    onFileOpened?: (file: { path: string; name: string }) => void;
    onFileSaved?: (file: { path: string; name: string }) => void;
  },
  onEditorNavigationTarget?: (target: EditorNavigationTarget) => void,
) {
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const closeStateRef = useRef({
    tabs,
    confirmBeforeClosingDirtyTabs:
      settings.workspace.confirmBeforeClosingDirtyTabs,
  });
  closeStateRef.current = {
    tabs,
    confirmBeforeClosingDirtyTabs:
      settings.workspace.confirmBeforeClosingDirtyTabs,
  };
  const saveTabRef = useRef<
    (tab: QueryTab, options?: { notifySuccess?: boolean }) => Promise<boolean>
  >(async () => false);

  async function openFile(
    path: string,
    target?: Omit<EditorNavigationTarget, "path">,
  ) {
    logger.info("file.open.start", { path, targetLineNumber: target?.lineNumber });
    const existingTab = tabs.find(
      (tab) => isFileQueryTab(tab) && tab.source.path === path,
    );

    if (existingTab) {
      setActiveTabId(existingTab.id);
      if (target) {
        onEditorNavigationTarget?.({ path, ...target });
      }
      logger.info("file.open.existingTab", { path, tabId: existingTab.id });
      callbacksRef.current?.onFileOpened?.({
        path,
        name: existingTab.title,
      });
      return true;
    }

    try {
      const file = await readQueryFile(path);
      const nextTab = makeFileQueryTab({
        path: file.path,
        title: file.name,
        query: file.query,
        connectionId: activeConnectionId,
      });
      setTabs((current) => [...current, nextTab]);
      setActiveTabId(nextTab.id);
      if (target) {
        onEditorNavigationTarget?.({ path: file.path, ...target });
      }
      logger.info("file.open.success", {
        path: file.path,
        tabId: nextTab.id,
        queryLength: file.query.length,
      });
      callbacksRef.current?.onFileOpened?.({
        path: file.path,
        name: file.name,
      });
      return true;
    } catch (error) {
      logger.warn("file.open.failed", { path, error });
      pushToast({
        tone: "error",
        title: "Could not open file",
        message: extractErrorMessage(error),
      });
      return false;
    }
  }

  async function openFilePicker() {
    try {
      logger.info("file.openPicker.start");
      const path = await pickQueryFile(projectRootPath);

      if (!path) {
        logger.info("file.openPicker.cancelled");
        return;
      }

      await openFile(path);
    } catch (error) {
      logger.warn("file.openPicker.failed", { error });
      pushToast({
        tone: "error",
        title: "Could not open file",
        message: extractErrorMessage(error),
      });
    }
  }

  async function saveActiveTab() {
    if (!activeTab) {
      return false;
    }

    return saveTab(activeTab);
  }

  async function saveActiveTabAs() {
    if (!activeTab) {
      return false;
    }

    return saveTabAs(activeTab);
  }

  async function saveAllTabs() {
    const saveCandidates = tabs.filter((tab) =>
      isFileQueryTab(tab) ? isQueryTabDirty(tab) : true,
    );
    logger.info("file.saveAll.start", { candidateCount: saveCandidates.length });
    let savedCount = 0;

    for (const tab of saveCandidates) {
      const saved = await saveTab(tab, { notifySuccess: false });

      if (!saved) {
        pushToast({
          tone: "info",
          title: "Save All canceled",
          message:
            savedCount > 0
              ? `${savedCount} tab${savedCount === 1 ? "" : "s"} saved before canceling.`
              : "No tabs were saved.",
        });
        logger.warn("file.saveAll.cancelled", { savedCount });
        return savedCount;
      }

      savedCount += 1;
    }

    pushToast({
      tone: "success",
      title: "Save All finished",
      message:
        savedCount > 0
          ? `${savedCount} tab${savedCount === 1 ? "" : "s"} saved.`
          : "Nothing needed saving.",
    });

    logger.info("file.saveAll.success", { savedCount });
    return savedCount;
  }

  async function saveDirtyFileTabs() {
    let savedCount = 0;

    for (const tab of tabs) {
      if (!isFileQueryTab(tab) || !isQueryTabDirty(tab)) {
        continue;
      }

      const saved = await saveTab(tab, { notifySuccess: false });

      if (!saved) {
        return false;
      }

      savedCount += 1;
    }

    if (savedCount > 0) {
      logger.info("file.saveDirty.success", { savedCount });
      pushToast({
        tone: "success",
        title: "Files saved",
        message: `${savedCount} file tab${savedCount === 1 ? "" : "s"} saved.`,
      });
    }

    return true;
  }

  async function saveTab(
    tab: QueryTab,
    options?: { notifySuccess?: boolean },
  ) {
    if (isFileQueryTab(tab)) {
      return saveTabToPath(tab, tab.source.path, options);
    }

    return saveTabAs(tab, options);
  }

  async function saveTabAs(
    tab: QueryTab,
    options?: { notifySuccess?: boolean },
  ) {
    try {
      logger.info("file.saveAs.start", { tabId: tab.id, sourceKind: tab.source.kind });
      const defaultPath = isFileQueryTab(tab)
        ? tab.source.path
        : projectRootPath
          ? await join(
              projectRootPath,
              `${sanitizeFileName(tab.title || "query")}.${getDefaultQueryFileExtensionForQueryTab(tab)}`,
            )
          : undefined;
      const selectedPath = await promptSaveQueryFile(defaultPath);

      if (!selectedPath) {
        logger.info("file.saveAs.cancelled", { tabId: tab.id });
        return false;
      }

      return saveTabToPath(tab, selectedPath, options);
    } catch (error) {
      logger.warn("file.saveAs.failed", { tabId: tab.id, error });
      pushToast({
        tone: "error",
        title: "Could not save file",
        message: extractErrorMessage(error),
      });
      return false;
    }
  }

  async function saveTabToPath(
    tab: QueryTab,
    path: string,
    options?: { notifySuccess?: boolean },
  ) {
    try {
      logger.info("file.save.start", {
        tabId: tab.id,
        path,
        queryLength: tab.query.length,
      });
      const savedFile = await writeQueryFile(path, tab.query);

      setTabs((current) =>
        current.map((entry) =>
          entry.id === tab.id
            ? {
                ...entry,
                title: savedFile.name,
                source: {
                  kind: "file" as const,
                  path: savedFile.path,
                },
                savedQuery: tab.query,
              }
            : entry,
        ),
      );

      callbacksRef.current?.onFileSaved?.({
        path: savedFile.path,
        name: savedFile.name,
      });

      if (options?.notifySuccess ?? true) {
        pushToast({
          tone: "success",
          title: "File saved",
          message: savedFile.path,
        });
      }

      logger.info("file.save.success", {
        tabId: tab.id,
        path: savedFile.path,
      });
      return true;
    } catch (error) {
      logger.warn("file.save.failed", { tabId: tab.id, path, error });
      pushToast({
        tone: "error",
        title: "Could not save file",
        message: extractErrorMessage(error),
      });
      return false;
    }
  }

  saveTabRef.current = saveTab;

  const closeTabWithConfirm = useCallback(async (
    tabId: string,
    onClose: (tabId: string) => Promise<void> | void,
  ) => {
    const { tabs: currentTabs, confirmBeforeClosingDirtyTabs } =
      closeStateRef.current;
    const tabToClose = currentTabs.find((tab) => tab.id === tabId);

    if (
      tabToClose &&
      shouldConfirmBeforeClosingQueryTab(tabToClose) &&
      confirmBeforeClosingDirtyTabs
    ) {
      const closePromptSubject = isFileQueryTab(tabToClose)
        ? tabToClose.title
        : `scratchpad ${tabToClose.title}`;
      const closeDecision = await message(
        `Save changes to ${closePromptSubject} before closing?`,
        {
          title: "Unsaved changes",
          kind: "warning",
          buttons: {
            yes: "Save",
            no: "Discard",
            cancel: "Cancel",
          },
        },
      );

      if (closeDecision === "Cancel") {
        return false;
      }

      if (closeDecision === "Save") {
        const saved = await saveTabRef.current(tabToClose);

        if (!saved) {
          return false;
        }
      }
    }

    await onClose(tabId);
    return true;
  }, []);

  const reconcileRenamedProjectEntry = useCallback((
    oldPath: string,
    newPath: string,
    name: string,
    kind: "directory" | "file",
  ) => {
    setTabs((current) =>
      current.map((tab) => {
        if (!isFileQueryTab(tab)) {
          return tab;
        }

        if (kind === "file" && tab.source.path === oldPath) {
          return {
            ...tab,
            title: name,
            source: { kind: "file", path: newPath },
          };
        }

        if (kind === "directory" && isSameOrChildPath(oldPath, tab.source.path)) {
          return {
            ...tab,
            source: {
              kind: "file",
              path: replacePathPrefix(tab.source.path, oldPath, newPath),
            },
          };
        }

        return tab;
      }),
    );
  }, [setTabs]);

  const prepareProjectEntryDelete = useCallback(async (
    path: string,
    kind: "directory" | "file",
  ) => {
    const targetTabs = closeStateRef.current.tabs.filter((tab) =>
      isFileQueryTab(tab) &&
      (kind === "directory"
        ? isSameOrChildPath(path, tab.source.path)
        : tab.source.path === path),
    );
    const dirtyTabs = targetTabs.filter(isQueryTabDirty);

    if (dirtyTabs.length > 0) {
      const decision = await message(
        `Save changes to ${dirtyTabs.length} open file${dirtyTabs.length === 1 ? "" : "s"} before deleting?`,
        {
          title: "Delete project item",
          kind: "warning",
          buttons: {
            yes: "Save",
            no: "Discard",
            cancel: "Cancel",
          },
        },
      );

      if (decision === "Cancel") {
        return false;
      }

      if (decision === "Save") {
        for (const tab of dirtyTabs) {
          const saved = await saveTabRef.current(tab, { notifySuccess: false });

          if (!saved) {
            return false;
          }
        }
      }
    }

    const targetIds = new Set(targetTabs.map((tab) => tab.id));
    setTabs((current) => current.filter((tab) => !targetIds.has(tab.id)));
    return true;
  }, [setTabs]);

  return {
    openFile,
    openFilePicker,
    saveActiveTab,
    saveActiveTabAs,
    saveAllTabs,
    saveDirtyFileTabs,
    saveTab,
    closeTabWithConfirm,
    reconcileRenamedProjectEntry,
    prepareProjectEntryDelete,
  };
}

function sanitizeFileName(value: string) {
  const trimmed = value.trim();
  const sanitized = trimmed.replace(/[<>:"/\\|?*]/g, "-");
  return sanitized.length > 0 ? sanitized : "query";
}

function isSameOrChildPath(parentPath: string, path: string) {
  return (
    path === parentPath ||
    path.startsWith(`${parentPath}/`) ||
    path.startsWith(`${parentPath}\\`)
  );
}

function replacePathPrefix(path: string, oldPrefix: string, newPrefix: string) {
  if (path === oldPrefix) {
    return newPrefix;
  }

  return `${newPrefix}${path.slice(oldPrefix.length)}`;
}
