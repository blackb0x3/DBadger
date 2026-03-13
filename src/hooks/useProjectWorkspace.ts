import { basename } from "@tauri-apps/api/path";
import { useEffect, useEffectEvent, useState } from "react";

import { pickProjectDirectory, readProjectEntries } from "../lib/projectFiles";
import type { AppToast, ProjectEntry, WorkspaceProject } from "../types";

export interface ProjectTreeNodeState {
  expanded: boolean;
  loaded: boolean;
  loading: boolean;
  children: ProjectEntry[];
  error?: string;
}

export function useProjectWorkspace(
  pushToast: (toast: Omit<AppToast, "id">) => void,
  onProjectPathChange: (path: string | undefined) => void,
) {
  const [activeProject, setActiveProject] = useState<WorkspaceProject>();
  const [treeState, setTreeState] = useState<Record<string, ProjectTreeNodeState>>(
    {},
  );

  const loadProjectDirectory = useEffectEvent((path: string) => {
    void loadDirectory(path);
  });

  useEffect(() => {
    if (!activeProject) {
      return;
    }

    for (const [path, state] of Object.entries(treeState)) {
      if (state.expanded && !state.loaded && !state.loading && !state.error) {
        loadProjectDirectory(path);
      }
    }
  }, [activeProject, treeState]);

  async function loadDirectory(path: string) {
    setTreeState((current) => ({
      ...current,
      [path]: {
        expanded: current[path]?.expanded ?? true,
        loaded: false,
        loading: true,
        children: current[path]?.children ?? [],
        error: undefined,
      },
    }));

    try {
      const children = await readProjectEntries(path);
      setTreeState((current) => ({
        ...current,
        [path]: {
          expanded: current[path]?.expanded ?? true,
          loaded: true,
          loading: false,
          children,
        },
      }));
    } catch (error) {
      setTreeState((current) => ({
        ...current,
        [path]: {
          expanded: current[path]?.expanded ?? true,
          loaded: false,
          loading: false,
          children: [],
          error: error instanceof Error ? error.message : String(error),
        },
      }));
    }
  }

  async function openProject() {
    try {
      const project = await pickProjectDirectory(activeProject?.rootPath);

      if (!project) {
        return;
      }

      setActiveProject(project);
      setTreeState({
        [project.rootPath]: {
          expanded: true,
          loaded: false,
          loading: false,
          children: [],
        },
      });
      onProjectPathChange(project.rootPath);
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not open project",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  function closeProject() {
    setActiveProject(undefined);
    setTreeState({});
    onProjectPathChange(undefined);
  }

  function refreshProject() {
    if (!activeProject) {
      return;
    }

    setTreeState({
      [activeProject.rootPath]: {
        expanded: true,
        loaded: false,
        loading: false,
        children: [],
      },
    });
  }

  function toggleNode(node?: ProjectEntry) {
    if (!activeProject) {
      return;
    }

    const path = node?.path ?? activeProject.rootPath;
    const state = treeState[path];
    const nextExpanded = !state?.expanded;

    setTreeState((current) => ({
      ...current,
      [path]: {
        expanded: nextExpanded,
        loaded: state?.loaded ?? false,
        loading: nextExpanded && !(state?.loaded ?? false),
        children: state?.children ?? [],
        error: nextExpanded ? undefined : state?.error,
      },
    }));

    if (!nextExpanded || state?.loaded) {
      return;
    }

    void loadDirectory(path);
  }

  async function restoreProject(rootPath: string) {
    try {
      setActiveProject({
        rootPath,
        name: await basename(rootPath),
      });
      setTreeState({
        [rootPath]: {
          expanded: true,
          loaded: false,
          loading: false,
          children: [],
        },
      });
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not restore project",
        message: error instanceof Error ? error.message : String(error),
      });
      onProjectPathChange(undefined);
    }
  }

  return {
    activeProject,
    projectTreeState: treeState,
    openProject,
    closeProject,
    refreshProject,
    toggleNode,
    restoreProject,
  };
}
