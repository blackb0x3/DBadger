import { basename, join } from "@tauri-apps/api/path";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readDir, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";

import type { ProjectEntry, WorkspaceProject } from "../types";

const QUERY_FILE_FILTERS = [
  {
    name: "Query files",
    extensions: ["sql", "psql", "pgsql", "cql", "cypher", "json", "js", "txt"],
  },
];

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

export async function readProjectEntries(path: string): Promise<ProjectEntry[]> {
  const entries = await readDir(path);
  const projectEntries = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory || entry.isFile)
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
