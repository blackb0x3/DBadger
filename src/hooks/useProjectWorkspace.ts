import { basename } from "@tauri-apps/api/path";
import { exists } from "@tauri-apps/plugin-fs";
import { useEffect, useEffectEvent, useState } from "react";

import { pickProjectDirectory, readProjectEntries } from "../lib/projectFiles";
import { logger } from "../lib/logger";
import type { ProjectFileFilterMode } from "../types";
import { extractErrorMessage, type AppToast, type ProjectEntry, type WorkspaceProject } from "../types";

export interface ProjectTreeNodeState {
  expanded: boolean;
  loaded: boolean;
  loading: boolean;
  children: ProjectEntry[];
  error?: string;
}

export function useProjectWorkspace(
  pushToast: (toast: Omit<AppToast, "id">) => void,
  options: {
    onProjectPathChange: (path: string | undefined) => void;
    onExpandedPathsChange: (paths: string[]) => void;
    onProjectOpened?: (project: WorkspaceProject) => void;
    showHiddenFiles: boolean;
    fileFilterMode: ProjectFileFilterMode;
    restoreExpandedFolders: boolean;
    savedExpandedPaths: string[];
  },
) {
  const [activeProject, setActiveProject] = useState<WorkspaceProject>();
  const [treeState, setTreeState] = useState<Record<string, ProjectTreeNodeState>>(
    {},
  );
  const {
    fileFilterMode,
    onExpandedPathsChange,
    onProjectOpened,
    onProjectPathChange,
    restoreExpandedFolders,
    savedExpandedPaths,
    showHiddenFiles,
  } = options;
  const activeProjectRootPath = activeProject?.rootPath;

  const loadProjectDirectory = useEffectEvent((path: string) => {
    void loadDirectory(path);
  });

  // Wrap the callback in useEffectEvent so the effect below doesn't need to
  // list it as a dependency — the latest reference is always captured without
  // re-running the effect whenever App.tsx re-renders.
  const notifyExpandedPathsChange = useEffectEvent((paths: string[]) => {
    onExpandedPathsChange(paths);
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

  useEffect(() => {
    if (!activeProjectRootPath) {
      return;
    }

    setTreeState({
      [activeProjectRootPath]: {
        expanded: true,
        loaded: false,
        loading: false,
        children: [],
      },
    });
  }, [
    activeProjectRootPath,
    fileFilterMode,
    restoreExpandedFolders,
    showHiddenFiles,
  ]);

  useEffect(() => {
    if (!activeProject) {
      return;
    }

    const nextExpandedPaths = restoreExpandedFolders
      ? collectExpandedProjectPaths(treeState, activeProject.rootPath)
      : [];

    if (!areStringArraysEqual(nextExpandedPaths, savedExpandedPaths)) {
      notifyExpandedPathsChange(nextExpandedPaths);
    }
  }, [
    activeProject,
    restoreExpandedFolders,
    savedExpandedPaths,
    treeState,
  ]);

  async function loadDirectory(path: string) {
    logger.debug("project.directory.load.start", { path });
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
      const children = await readProjectEntries(path, {
        showHiddenFiles,
        fileFilterMode,
      });
      logger.debug("project.directory.load.success", {
        path,
        childCount: children.length,
        showHiddenFiles,
        fileFilterMode,
      });
      setTreeState((current) => ({
        ...withRestoredDirectoryState(current, path, children, {
          restoreExpandedFolders,
          savedExpandedPaths: activeProject
            ? filterExpandedPathsForProject(
                savedExpandedPaths,
                activeProject.rootPath,
              )
            : [],
        }),
      }));
    } catch (error) {
      logger.warn("project.directory.load.failed", { path, error });
      setTreeState((current) => ({
        ...current,
        [path]: {
          expanded: current[path]?.expanded ?? true,
          loaded: false,
          loading: false,
          children: [],
          error: extractErrorMessage(error),
        },
      }));
    }
  }

  async function openProject() {
    try {
      logger.info("project.openPicker.start");
      const project = await pickProjectDirectory(activeProject?.rootPath);

      if (!project) {
        logger.info("project.openPicker.cancelled");
        return;
      }

      await openProjectAtPath(project.rootPath, project.name);
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not open project",
        message: extractErrorMessage(error),
      });
    }
  }

  async function openProjectAtPath(rootPath: string, name?: string) {
    try {
      logger.info("project.open.start", { path: rootPath, hasName: Boolean(name) });
      const projectExists = await exists(rootPath);

      if (!projectExists) {
        throw new Error("The selected project folder could not be found.");
      }

      const project = {
        rootPath,
        name: name ?? (await basename(rootPath)),
      };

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
      onProjectOpened?.(project);
      logger.info("project.open.success", { path: project.rootPath, name: project.name });
      return true;
    } catch (error) {
      logger.warn("project.open.failed", { path: rootPath, error });
      pushToast({
        tone: "error",
        title: "Could not open project",
        message: extractErrorMessage(error),
      });
      return false;
    }
  }

  function closeProject() {
    logger.info("project.close", { path: activeProject?.rootPath });
    setActiveProject(undefined);
    setTreeState({});
    onProjectPathChange(undefined);
    onExpandedPathsChange([]);
  }

  function refreshProject() {
    if (!activeProject) {
      return;
    }

    logger.info("project.refresh", { path: activeProject.rootPath });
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
      logger.info("project.restore.start", { path: rootPath });
      const projectExists = await exists(rootPath);

      if (!projectExists) {
        throw new Error("The saved project folder could not be found.");
      }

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
      logger.info("project.restore.success", { path: rootPath });
    } catch (error) {
      logger.warn("project.restore.failed", { path: rootPath, error });
      pushToast({
        tone: "error",
        title: "Could not restore project",
        message: extractErrorMessage(error),
      });
      onProjectPathChange(undefined);
    }
  }

  return {
    activeProject,
    projectTreeState: treeState,
    openProject,
    openProjectAtPath,
    closeProject,
    refreshProject,
    toggleNode,
    restoreProject,
  };
}

function withRestoredDirectoryState(
  current: Record<string, ProjectTreeNodeState>,
  path: string,
  children: ProjectEntry[],
  options: {
    restoreExpandedFolders: boolean;
    savedExpandedPaths: string[];
  },
) {
  const next: Record<string, ProjectTreeNodeState> = {
    ...current,
    [path]: {
      expanded: current[path]?.expanded ?? true,
      loaded: true,
      loading: false,
      children,
    },
  };

  if (!options.restoreExpandedFolders) {
    return next;
  }

  const savedExpandedPaths = new Set(options.savedExpandedPaths);
  for (const child of children) {
    if (child.kind !== "directory" || !savedExpandedPaths.has(child.path)) {
      continue;
    }

    next[child.path] = {
      expanded: true,
      loaded: current[child.path]?.loaded ?? false,
      loading: false,
      children: current[child.path]?.children ?? [],
      error: undefined,
    };
  }

  return next;
}

function collectExpandedProjectPaths(
  treeState: Record<string, ProjectTreeNodeState>,
  rootPath: string,
) {
  return Object.entries(treeState)
    .filter(([path, state]) => path !== rootPath && state.expanded)
    .map(([path]) => path)
    .sort();
}

function filterExpandedPathsForProject(paths: string[], rootPath: string) {
  return paths.filter((path) => isProjectPath(rootPath, path)).sort();
}

function isProjectPath(rootPath: string, path: string) {
  return (
    path === rootPath ||
    path.startsWith(`${rootPath}/`) ||
    path.startsWith(`${rootPath}\\`)
  );
}

function areStringArraysEqual(left: string[], right: string[]) {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((entry, index) => entry === right[index]);
}
