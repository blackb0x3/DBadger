import { useCallback, useEffect, useState } from "react";

import type { SnippetSaveRequest, SnippetScope } from "../components/SnippetsToolWindow";
import { logger } from "../lib/logger";
import type { AppSettingsSaveOptions } from "../lib/settings";
import {
  exportSnippetLibraryToFile,
  importSnippetLibraryFromFile,
  loadProjectSnippets,
  makeQuerySnippet,
  mergeSnippets,
  saveProjectSnippets,
  summarizeSnippetForLog,
  updateQuerySnippet,
} from "../lib/snippets";
import type {
  AppSettings,
  AppToast,
  QuerySnippet,
  WorkspaceProject,
} from "../types";

interface UseSnippetsOptions {
  activeProject?: WorkspaceProject;
  appSnippets: QuerySnippet[];
  transformSettings: (
    transform: (current: AppSettings) => AppSettings,
    options?: AppSettingsSaveOptions,
  ) => void;
  pushToast: (toast: Omit<AppToast, "id">) => void;
}

export function useSnippets({
  activeProject,
  appSnippets,
  transformSettings,
  pushToast,
}: UseSnippetsOptions) {
  const [projectSnippets, setProjectSnippets] = useState<QuerySnippet[]>([]);

  useEffect(() => {
    let cancelled = false;

    if (!activeProject) {
      setProjectSnippets([]);
      return;
    }

    logger.info("snippets.project.load.start", {
      projectPath: activeProject.rootPath,
    });
    void loadProjectSnippets(activeProject.rootPath)
      .then((snippets) => {
        if (cancelled) {
          return;
        }
        setProjectSnippets(snippets);
        logger.info("snippets.project.load.success", {
          projectPath: activeProject.rootPath,
          snippetCount: snippets.length,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setProjectSnippets([]);
        logger.warn("snippets.project.load.failed", {
          projectPath: activeProject.rootPath,
          errorName: error instanceof Error ? error.name : typeof error,
        });
        pushToast({
          tone: "error",
          title: "Could not load project snippets",
          message: error instanceof Error ? error.message : "Unable to read project snippets.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [activeProject, pushToast]);

  const replaceSnippetsForScope = useCallback(async (
    scope: SnippetScope,
    snippets: QuerySnippet[],
  ) => {
    if (scope === "app") {
      transformSettings((current) => ({
        ...current,
        snippets: {
          ...current.snippets,
          app: snippets,
        },
      }), { reason: "snippets" });
      return;
    }

    if (!activeProject) {
      throw new Error("Open a project before saving project snippets.");
    }

    await saveProjectSnippets(activeProject.rootPath, snippets);
    setProjectSnippets(snippets);
  }, [activeProject, transformSettings]);

  const getSnippetsForScope = useCallback((scope: SnippetScope) => {
    return scope === "app" ? appSnippets : projectSnippets;
  }, [appSnippets, projectSnippets]);

  const saveSnippet = useCallback(async (
    scope: SnippetScope,
    request: SnippetSaveRequest,
  ) => {
    const snippet = request.existing
      ? updateQuerySnippet(request.existing, request)
      : makeQuerySnippet(request);
    const sourceSnippets = getSnippetsForScope(scope);
    const withoutExisting = sourceSnippets.filter((entry) => entry.id !== snippet.id);
    const nextSnippets = [...withoutExisting, snippet].sort((left, right) =>
      left.name.localeCompare(right.name),
    );

    await replaceSnippetsForScope(scope, nextSnippets);
    logger.info("snippets.saved", summarizeSnippetForLog(snippet, scope));
  }, [getSnippetsForScope, replaceSnippetsForScope]);

  const deleteSnippet = useCallback(async (
    scope: SnippetScope,
    snippet: QuerySnippet,
  ) => {
    const nextSnippets = getSnippetsForScope(scope).filter(
      (entry) => entry.id !== snippet.id,
    );

    await replaceSnippetsForScope(scope, nextSnippets);
    logger.info("snippets.deleted", summarizeSnippetForLog(snippet, scope));
  }, [getSnippetsForScope, replaceSnippetsForScope]);

  const importSnippets = useCallback(async (scope: SnippetScope) => {
    const imported = await importSnippetLibraryFromFile();
    if (!imported) {
      logger.info("snippets.import.cancelled", { scope });
      return;
    }

    const currentSnippets = getSnippetsForScope(scope);
    const merged = mergeSnippets(currentSnippets, imported.parsed.library.snippets);
    await replaceSnippetsForScope(scope, merged.snippets);
    logger.info("snippets.import.success", {
      scope,
      snippetCount: merged.snippets.length,
      insertedCount: merged.insertedCount,
      updatedCount: merged.updatedCount,
      skippedCount: imported.parsed.skippedCount,
    });
    pushToast({
      tone: "success",
      title: "Snippets imported",
      message:
        imported.parsed.skippedCount > 0
          ? `Imported ${merged.insertedCount + merged.updatedCount}; skipped ${imported.parsed.skippedCount} malformed snippets.`
          : `Imported ${merged.insertedCount + merged.updatedCount} snippets.`,
    });
  }, [getSnippetsForScope, pushToast, replaceSnippetsForScope]);

  const exportSnippets = useCallback(async (
    scope: SnippetScope,
    snippets: QuerySnippet[],
  ) => {
    const destination = await exportSnippetLibraryToFile(
      snippets,
      scope === "project" ? ".dbadgersnippets" : "dbadger-snippets.json",
    );

    if (!destination) {
      logger.info("snippets.export.cancelled", { scope });
      return;
    }

    logger.info("snippets.export.success", {
      scope,
      snippetCount: snippets.length,
      destination,
    });
    pushToast({
      tone: "success",
      title: "Snippets exported",
      message: `Saved ${snippets.length} snippets to ${destination}.`,
    });
  }, [pushToast]);

  return {
    projectSnippets,
    saveSnippet,
    deleteSnippet,
    importSnippets,
    exportSnippets,
  };
}
