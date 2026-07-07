import { join } from "@tauri-apps/api/path";
import { open, save } from "@tauri-apps/plugin-dialog";
import { exists, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";

import type { DatabaseKind, QuerySnippet, SnippetLibrary } from "../types";

export const PROJECT_SNIPPETS_FILE_NAME = ".dbadgersnippets";
export const SUPPORTED_SNIPPET_DATABASE_KINDS: DatabaseKind[] = [
  "postgresql",
  "mysql",
  "sqlite",
  "mongodb",
  "neo4j",
  "azuresql",
];

export interface SnippetInput {
  id?: string;
  name: string;
  databaseKinds: DatabaseKind[];
  query: string;
  tags?: string[];
  folderPath?: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SnippetFilter {
  databaseKind?: DatabaseKind | "all";
  folderPath?: string | "all";
  tags?: string[];
  searchText?: string;
}

export interface ParsedSnippetLibrary {
  library: SnippetLibrary;
  skippedCount: number;
}

export interface MergeSnippetsResult {
  snippets: QuerySnippet[];
  insertedCount: number;
  updatedCount: number;
}

export function createSnippetId() {
  return crypto.randomUUID();
}

export function makeQuerySnippet(input: SnippetInput): QuerySnippet {
  const now = new Date().toISOString();
  const snippet = normalizeSnippet({
    ...input,
    id: input.id ?? createSnippetId(),
    createdAt: input.createdAt ?? now,
    updatedAt: input.updatedAt ?? now,
  });

  if (!snippet) {
    throw new Error("Snippet requires a name, query, and at least one database kind.");
  }

  return snippet;
}

export function updateQuerySnippet(
  existing: QuerySnippet,
  input: Omit<SnippetInput, "id" | "createdAt">,
): QuerySnippet {
  return makeQuerySnippet({
    ...input,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  });
}

export function normalizeSnippets(value: unknown): QuerySnippet[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const byId = new Map<string, QuerySnippet>();
  for (const entry of value) {
    const normalized = normalizeSnippet(entry);

    if (!normalized) {
      continue;
    }

    byId.set(normalized.id, normalized);
  }

  return Array.from(byId.values()).sort((left, right) =>
    left.name.localeCompare(right.name),
  );
}

export function normalizeSnippet(value: unknown): QuerySnippet | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = normalizeNonEmptyString(value.id);
  const name = normalizeNonEmptyString(value.name);
  const query = typeof value.query === "string" ? value.query : undefined;
  const databaseKinds = normalizeDatabaseKinds(value.databaseKinds);
  const createdAt = normalizeTimestamp(value.createdAt);
  const updatedAt = normalizeTimestamp(value.updatedAt);

  if (
    !id ||
    !name ||
    !query ||
    query.trim().length === 0 ||
    databaseKinds.length === 0 ||
    !createdAt ||
    !updatedAt
  ) {
    return null;
  }

  const tags = normalizeTags(value.tags);
  const folderPath = normalizeFolderPath(value.folderPath);
  const description = normalizeNonEmptyString(value.description);

  return {
    id,
    name,
    databaseKinds,
    query,
    tags,
    ...(folderPath ? { folderPath } : {}),
    ...(description ? { description } : {}),
    createdAt,
    updatedAt,
  };
}

export function parseSnippetLibrary(value: unknown): ParsedSnippetLibrary {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.snippets)) {
    const snippetsValue = isRecord(value) ? value.snippets : undefined;
    return {
      library: { version: 1, snippets: [] },
      skippedCount: Array.isArray(snippetsValue)
        ? snippetsValue.length
        : 0,
    };
  }

  const snippets: QuerySnippet[] = [];
  const seenIds = new Set<string>();
  let skippedCount = 0;

  for (const entry of value.snippets) {
    const normalized = normalizeSnippet(entry);

    if (!normalized || seenIds.has(normalized.id)) {
      skippedCount += 1;
      continue;
    }

    snippets.push(normalized);
    seenIds.add(normalized.id);
  }

  return {
    library: {
      version: 1,
      snippets: snippets.sort((left, right) => left.name.localeCompare(right.name)),
    },
    skippedCount,
  };
}

export function parseSnippetLibraryJson(raw: string): ParsedSnippetLibrary {
  return parseSnippetLibrary(JSON.parse(raw) as unknown);
}

export function serializeSnippetLibrary(snippets: QuerySnippet[]): string {
  const payload: SnippetLibrary = {
    version: 1,
    snippets: normalizeSnippets(snippets),
  };

  return JSON.stringify(payload, null, 2);
}

export function mergeSnippets(
  current: QuerySnippet[],
  imported: QuerySnippet[],
): MergeSnippetsResult {
  const byId = new Map(current.map((snippet) => [snippet.id, snippet]));
  let insertedCount = 0;
  let updatedCount = 0;

  for (const snippet of imported) {
    if (byId.has(snippet.id)) {
      updatedCount += 1;
    } else {
      insertedCount += 1;
    }
    byId.set(snippet.id, snippet);
  }

  return {
    snippets: normalizeSnippets(Array.from(byId.values())),
    insertedCount,
    updatedCount,
  };
}

export function filterSnippets(
  snippets: QuerySnippet[],
  filter: SnippetFilter,
): QuerySnippet[] {
  const search = filter.searchText?.trim().toLowerCase() ?? "";
  const requiredTags = normalizeTags(filter.tags);
  const folderPath =
    filter.folderPath && filter.folderPath !== "all"
      ? normalizeFolderPath(filter.folderPath)
      : undefined;

  return snippets.filter((snippet) => {
    if (
      filter.databaseKind &&
      filter.databaseKind !== "all" &&
      !snippet.databaseKinds.includes(filter.databaseKind)
    ) {
      return false;
    }

    if (folderPath && snippet.folderPath !== folderPath) {
      return false;
    }

    if (
      requiredTags.length > 0 &&
      !requiredTags.every((tag) => snippet.tags.includes(tag))
    ) {
      return false;
    }

    if (!search) {
      return true;
    }

    const haystack = [
      snippet.name,
      snippet.description ?? "",
      snippet.folderPath ?? "",
      snippet.tags.join(" "),
      snippet.query,
    ].join(" ").toLowerCase();

    return haystack.includes(search);
  });
}

export async function loadProjectSnippets(
  projectRootPath: string | undefined,
): Promise<QuerySnippet[]> {
  if (!projectRootPath) {
    return [];
  }

  const path = await getProjectSnippetsPath(projectRootPath);
  if (!(await exists(path))) {
    return [];
  }

  const raw = await readTextFile(path);
  return parseSnippetLibraryJson(raw).library.snippets;
}

export async function saveProjectSnippets(
  projectRootPath: string,
  snippets: QuerySnippet[],
) {
  const path = await getProjectSnippetsPath(projectRootPath);
  await writeTextFile(path, serializeSnippetLibrary(snippets));
}

export async function getProjectSnippetsPath(projectRootPath: string) {
  return join(projectRootPath, PROJECT_SNIPPETS_FILE_NAME);
}

export async function importSnippetLibraryFromFile(): Promise<
  | {
      sourcePath: string;
      parsed: ParsedSnippetLibrary;
    }
  | undefined
> {
  const selection = await open({
    title: "Import Snippets",
    multiple: false,
    filters: [
      {
        name: "JSON",
        extensions: ["json", "dbadgersnippets"],
      },
    ],
  });

  if (!selection || Array.isArray(selection)) {
    return undefined;
  }

  const raw = await readTextFile(selection);
  return {
    sourcePath: selection,
    parsed: parseSnippetLibraryJson(raw),
  };
}

export async function exportSnippetLibraryToFile(
  snippets: QuerySnippet[],
  defaultPath = "dbadger-snippets.json",
): Promise<string | undefined> {
  const destination = await save({
    title: "Export Snippets",
    defaultPath,
    filters: [
      {
        name: "JSON",
        extensions: ["json"],
      },
    ],
  });

  if (!destination) {
    return undefined;
  }

  await writeTextFile(destination, serializeSnippetLibrary(snippets));
  return destination;
}

export function summarizeSnippetForLog(
  snippet: QuerySnippet,
  scope: "app" | "project",
) {
  return {
    snippetId: snippet.id,
    scope,
    databaseKinds: snippet.databaseKinds,
    tagCount: snippet.tags.length,
    hasFolder: Boolean(snippet.folderPath),
    queryLength: snippet.query.length,
  };
}

function normalizeDatabaseKinds(value: unknown): DatabaseKind[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<DatabaseKind>();
  const kinds: DatabaseKind[] = [];

  for (const entry of value) {
    if (!isDatabaseKind(entry) || seen.has(entry)) {
      continue;
    }

    kinds.push(entry);
    seen.add(entry);
  }

  return kinds;
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const tags: string[] = [];

  for (const entry of value) {
    if (typeof entry !== "string") {
      continue;
    }

    const tag = entry.trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) {
      continue;
    }

    tags.push(tag);
    seen.add(key);
  }

  return tags;
}

function normalizeFolderPath(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const seen = new Set<string>();
  const parts = value
    .split(/[\\/]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => {
      const key = part.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });

  return parts.length > 0 ? parts.join("/") : undefined;
}

function normalizeNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function normalizeTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length === 0) {
    return undefined;
  }

  return Number.isNaN(Date.parse(value)) ? undefined : value;
}

function isDatabaseKind(value: unknown): value is DatabaseKind {
  return SUPPORTED_SNIPPET_DATABASE_KINDS.includes(value as DatabaseKind);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
