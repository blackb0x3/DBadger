import { basename, dirname, join } from "@tauri-apps/api/path";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  copyFile,
  exists,
  mkdir,
  readDir,
  readFile,
  readTextFile,
  remove,
  rename,
  writeFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";

import type { ProjectEntry, WorkspaceProject } from "../types";

export const QUERY_FILE_FILTERS = [
  {
    name: "Query files",
    extensions: ["sql", "psql", "pgsql", "cql", "cypher", "json", "js", "txt"],
  },
];

const QUERY_FILE_EXTENSIONS = new Set(
  QUERY_FILE_FILTERS.flatMap((filter) => filter.extensions.map((entry) => entry.toLowerCase())),
);

interface ReadProjectEntriesOptions {
  showHiddenFiles?: boolean;
  fileFilterMode?: "all" | "queryFiles";
}

export interface ProjectDirectorySnapshot {
  children: ProjectEntry[];
  error?: string;
}

export interface ProjectTreeSnapshot {
  directories: Record<string, ProjectDirectorySnapshot>;
}

export async function pickProjectDirectory(
  defaultPath?: string,
): Promise<WorkspaceProject | undefined> {
  const selection = await open({
    title: "Open Project Folder",
    directory: true,
    multiple: false,
    recursive: true,
    defaultPath,
  });

  if (!selection || Array.isArray(selection)) {
    return undefined;
  }

  return {
    rootPath: selection,
    name: await basename(selection),
  };
}

export async function pickQueryFile(
  defaultPath?: string,
): Promise<string | undefined> {
  const selection = await open({
    title: "Open Query File",
    multiple: false,
    defaultPath,
    filters: QUERY_FILE_FILTERS,
  });

  if (!selection || Array.isArray(selection)) {
    return undefined;
  }

  return selection;
}

export async function promptSaveQueryFile(
  defaultPath?: string,
): Promise<string | undefined> {
  const selection = await save({
    title: "Save Query File",
    defaultPath,
    filters: QUERY_FILE_FILTERS,
  });

  return selection ?? undefined;
}

export async function readProjectEntries(
  path: string,
  options?: ReadProjectEntriesOptions,
): Promise<ProjectEntry[]> {
  const entries = await readDir(path);
  const showHiddenFiles = options?.showHiddenFiles ?? true;
  const fileFilterMode = options?.fileFilterMode ?? "all";
  const projectEntries = await Promise.all(
    entries
      .filter((entry) => {
        if (!(entry.isDirectory || entry.isFile) || !entry.name) {
          return false;
        }

        if (!showHiddenFiles && entry.name.startsWith(".")) {
          return false;
        }

        if (entry.isDirectory) {
          return true;
        }

        return fileFilterMode === "all" || isQueryFileName(entry.name);
      })
      .map(async (entry): Promise<ProjectEntry> => ({
        name: entry.name,
        path: await join(path, entry.name),
        kind: entry.isDirectory ? "directory" : "file",
      })),
  );

  return projectEntries.sort((left, right) => {
    if (left.kind !== right.kind) {
      return left.kind === "directory" ? -1 : 1;
    }

    return left.name.localeCompare(right.name);
  });
}

export async function readProjectTree(
  rootPath: string,
  options?: ReadProjectEntriesOptions,
): Promise<ProjectTreeSnapshot> {
  const directories: Record<string, ProjectDirectorySnapshot> = {};

  async function readDirectory(path: string, root: boolean) {
    let children: ProjectEntry[];

    try {
      children = await readProjectEntries(path, options);
    } catch (error) {
      if (root) {
        throw error;
      }

      directories[path] = {
        children: [],
        error: extractProjectFileErrorMessage(error),
      };
      return;
    }

    directories[path] = { children };

    for (const child of children) {
      if (child.kind === "directory") {
        await readDirectory(child.path, false);
      }
    }
  }

  await readDirectory(rootPath, true);

  return { directories };
}

export async function readQueryFile(path: string) {
  return {
    path,
    name: await basename(path),
    query: await readTextFile(path),
  };
}

export async function writeQueryFile(path: string, query: string) {
  await writeTextFile(path, query);

  return {
    path,
    name: await basename(path),
  };
}

export async function createProjectFile(parentPath: string, name: string) {
  const destination = await resolveProjectChildPath(parentPath, name);
  await assertPathDoesNotExist(destination);
  await writeTextFile(destination, "");

  return {
    path: destination,
    name: await basename(destination),
  };
}

export async function createProjectFolder(parentPath: string, name: string) {
  const destination = await resolveProjectChildPath(parentPath, name);
  await assertPathDoesNotExist(destination);
  await mkdir(destination);

  return {
    path: destination,
    name: await basename(destination),
  };
}

export async function renameProjectEntry(path: string, name: string) {
  const parentPath = await dirname(path);
  const destination = await resolveProjectChildPath(parentPath, name);

  if (destination !== path) {
    await assertPathDoesNotExist(destination);
    await rename(path, destination);
  }

  return {
    path: destination,
    name: await basename(destination),
  };
}

export async function duplicateProjectFile(path: string, name?: string) {
  const parentPath = await dirname(path);
  const destination = name
    ? await resolveProjectChildPath(parentPath, name)
    : await resolveDuplicatePath(path);

  await assertPathDoesNotExist(destination);
  await copyFile(path, destination);

  return {
    path: destination,
    name: await basename(destination),
  };
}

export async function duplicateProjectFolder(path: string, name?: string) {
  const parentPath = await dirname(path);
  const destination = name
    ? await resolveProjectChildPath(parentPath, name)
    : await resolveDuplicatePath(path);

  await assertPathDoesNotExist(destination);
  await copyDirectory(path, destination);

  return {
    path: destination,
    name: await basename(destination),
  };
}

export async function deleteProjectEntry(path: string, recursive = false) {
  await remove(path, { recursive });
}

export async function resolveProjectChildPath(parentPath: string, name: string) {
  const trimmedName = validateProjectEntryName(name);
  return join(parentPath, trimmedName);
}

export async function resolveDuplicatePath(path: string) {
  const parentPath = await dirname(path);
  const sourceName = await basename(path);
  const { stem, extension } = splitFileName(sourceName);

  for (let index = 1; index < 10_000; index += 1) {
    const suffix = index === 1 ? " copy" : ` copy ${index}`;
    const candidate = await join(parentPath, `${stem}${suffix}${extension}`);

    if (!(await exists(candidate))) {
      return candidate;
    }
  }

  throw new Error("Could not find an available duplicate name.");
}

function isQueryFileName(name: string) {
  const extension = name.includes(".") ? name.split(".").pop()?.toLowerCase() : undefined;
  return Boolean(extension && QUERY_FILE_EXTENSIONS.has(extension));
}

function validateProjectEntryName(name: string) {
  const trimmed = name.trim();

  if (trimmed.length === 0) {
    throw new Error("Enter a name.");
  }

  if (
    trimmed === "." ||
    trimmed === ".." ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    hasReservedFilenameCharacter(trimmed)
  ) {
    throw new Error("Names cannot include path separators or reserved filename characters.");
  }

  return trimmed;
}

function hasReservedFilenameCharacter(value: string) {
  const reservedCharacters = new Set(["<", ">", ":", "\"", "|", "?", "*"]);

  for (const character of value) {
    if (reservedCharacters.has(character) || character.charCodeAt(0) < 32) {
      return true;
    }
  }

  return false;
}

async function assertPathDoesNotExist(path: string) {
  if (await exists(path)) {
    throw new Error("An item with that name already exists.");
  }
}

async function copyDirectory(sourcePath: string, destinationPath: string) {
  await mkdir(destinationPath);
  const entries = await readProjectEntries(sourcePath, {
    showHiddenFiles: true,
    fileFilterMode: "all",
  });

  for (const entry of entries) {
    const destination = await join(destinationPath, entry.name);

    if (entry.kind === "directory") {
      await copyDirectory(entry.path, destination);
      continue;
    }

    try {
      await copyFile(entry.path, destination);
    } catch {
      const content = await readFile(entry.path);
      await writeFile(destination, content);
    }
  }
}

function splitFileName(name: string) {
  const dotIndex = name.lastIndexOf(".");

  if (dotIndex <= 0) {
    return { stem: name, extension: "" };
  }

  return {
    stem: name.slice(0, dotIndex),
    extension: name.slice(dotIndex),
  };
}

function extractProjectFileErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
