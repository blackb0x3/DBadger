import { basename } from "@tauri-apps/api/path";
import { exists } from "@tauri-apps/plugin-fs";
import { useEffect, useEffectEvent, useState } from "react";

import {
  createProjectFile,
  createProjectFolder,
  deleteProjectEntry,
  duplicateProjectFile,
  duplicateProjectFolder,
  pickProjectDirectory,
  readProjectTree,
  renameProjectEntry,
  type ProjectTreeSnapshot,
} from "../lib/projectFiles";
import { invokeAllowProjectMetadataFiles } from "../lib/ipc";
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
    void loadProjectTree(path);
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

    for (const state of Object.values(treeState)) {
      if (state.expanded && !state.loaded && !state.loading && !state.error) {
        loadProjectDirectory(activeProject.rootPath);
        break;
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

  async function loadProjectTree(path: string) {
    logger.debug("project.tree.load.start", { path });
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
      const snapshot = await readProjectTree(path, {
        showHiddenFiles,
        fileFilterMode,
      });
      logger.debug("project.tree.load.success", {
        path,
        directoryCount: Object.keys(snapshot.directories).length,
        showHiddenFiles,
        fileFilterMode,
      });
      setTreeState((current) => ({
        ...withProjectTreeSnapshot(current, path, snapshot, {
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
      logger.warn("project.tree.load.failed", { path, error });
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

      await invokeAllowProjectMetadataFiles(project.rootPath);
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
    setTreeState((current) => ({
      [activeProject.rootPath]: {
        expanded: true,
        loaded: false,
        loading: false,
        children: current[activeProject.rootPath]?.children ?? [],
      },
    }));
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

    if (nextExpanded && !state?.loaded) {
      void loadProjectTree(activeProject.rootPath);
    }
  }

  async function createFile(parent: ProjectEntry | undefined, name: string) {
    if (!activeProject) {
      return undefined;
    }

    const parentPath = parent?.kind === "directory" ? parent.path : activeProject.rootPath;
    return runProjectMutation("project.file.create", { parentPath, name }, async () => {
      const file = await createProjectFile(parentPath, name);
      await loadProjectTree(activeProject.rootPath);
      return file;
    });
  }

  async function createFolder(parent: ProjectEntry | undefined, name: string) {
    if (!activeProject) {
      return undefined;
    }

    const parentPath = parent?.kind === "directory" ? parent.path : activeProject.rootPath;
    return runProjectMutation("project.folder.create", { parentPath, name }, async () => {
      const folder = await createProjectFolder(parentPath, name);
      await loadProjectTree(activeProject.rootPath);
      return folder;
    });
  }

  async function renameEntry(node: ProjectEntry | undefined, name: string) {
    if (!activeProject) {
      return undefined;
    }

    const sourcePath = node?.path ?? activeProject.rootPath;
    return runProjectMutation("project.entry.rename", { path: sourcePath, name }, async () => {
      const renamed = await renameProjectEntry(sourcePath, name);

      if (!node) {
        const project = { rootPath: renamed.path, name: renamed.name };
        await invokeAllowProjectMetadataFiles(project.rootPath);
        setActiveProject(project);
        onProjectPathChange(project.rootPath);
        onProjectOpened?.(project);
        await loadProjectTree(project.rootPath);
        return renamed;
      }

      await loadProjectTree(activeProject.rootPath);
      return renamed;
    });
  }

  async function duplicateEntry(node: ProjectEntry, name?: string) {
    if (!activeProject) {
      return undefined;
    }

    return runProjectMutation("project.entry.duplicate", {
      path: node.path,
      kind: node.kind,
      name,
    }, async () => {
      const duplicated =
        node.kind === "directory"
          ? await duplicateProjectFolder(node.path, name)
          : await duplicateProjectFile(node.path, name);
      await loadProjectTree(activeProject.rootPath);
      return duplicated;
    });
  }

  async function deleteEntry(node?: ProjectEntry) {
    if (!activeProject) {
      return false;
    }

    const sourcePath = node?.path ?? activeProject.rootPath;
    const kind = node?.kind ?? "directory";

    return runProjectMutation("project.entry.delete", { path: sourcePath, kind }, async () => {
      await deleteProjectEntry(sourcePath, kind === "directory");

      if (!node) {
        closeProject();
        return true;
      }

      await loadProjectTree(activeProject.rootPath);
      return true;
    }) ?? false;
  }

  async function restoreProject(rootPath: string) {
    try {
      logger.info("project.restore.start", { path: rootPath });
      const projectExists = await exists(rootPath);

      if (!projectExists) {
        throw new Error("The saved project folder could not be found.");
      }

      await invokeAllowProjectMetadataFiles(rootPath);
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
    createFile,
    createFolder,
    renameEntry,
    duplicateEntry,
    deleteEntry,
    restoreProject,
  };

  async function runProjectMutation<T>(
    event: string,
    payload: Record<string, unknown>,
    mutation: () => Promise<T>,
  ) {
    try {
      logger.info(`${event}.start`, payload);
      const result = await mutation();
      logger.info(`${event}.success`, payload);
      return result;
    } catch (error) {
      logger.warn(`${event}.failed`, { ...payload, error });
      pushToast({
        tone: "error",
        title: "Project file operation failed",
        message: extractErrorMessage(error),
      });
      return undefined;
    }
  }
}

function withProjectTreeSnapshot(
  current: Record<string, ProjectTreeNodeState>,
  path: string,
  snapshot: ProjectTreeSnapshot,
  options: {
    restoreExpandedFolders: boolean;
    savedExpandedPaths: string[];
  },
) {
  const savedExpandedPaths = new Set(options.savedExpandedPaths);
  const next: Record<string, ProjectTreeNodeState> = {};

  for (const [directoryPath, directory] of Object.entries(snapshot.directories)) {
    const isRoot = directoryPath === path;
    const previous = current[directoryPath];
    const restored = options.restoreExpandedFolders && savedExpandedPaths.has(directoryPath);

    next[directoryPath] = {
      expanded: isRoot || previous?.expanded || restored || false,
      loaded: true,
      loading: false,
      children: directory.children,
      error: directory.error,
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
