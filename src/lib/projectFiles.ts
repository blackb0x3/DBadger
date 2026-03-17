import { basename, join } from "@tauri-apps/api/path";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readDir, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";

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

function isQueryFileName(name: string) {
  const extension = name.includes(".") ? name.split(".").pop()?.toLowerCase() : undefined;
  return Boolean(extension && QUERY_FILE_EXTENSIONS.has(extension));
}
