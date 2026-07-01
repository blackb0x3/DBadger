import type {
  ConnectionConfig,
  QueryExecutionResult,
  QueryHistoryEntry,
  QueryHistorySettings,
  QueryHistorySourceRef,
  QueryTab,
} from "../types";

export const DEFAULT_QUERY_HISTORY_SETTINGS: QueryHistorySettings = {
  enabled: true,
  includeRedactedPreview: false,
  maxEntries: 500,
  maxAgeDays: 30,
  entries: [],
};

const MIN_QUERY_HISTORY_ENTRIES = 10;
const MAX_QUERY_HISTORY_ENTRIES = 5000;
const MIN_QUERY_HISTORY_AGE_DAYS = 1;
const MAX_QUERY_HISTORY_AGE_DAYS = 365;
const MAX_PREVIEW_LENGTH = 240;
const DAY_MS = 24 * 60 * 60 * 1000;

const SECRET_KEY_PATTERN =
  /((?:password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|secret|client[_-]?secret|private[_-]?key|api[_-]?key)\s*[:=]\s*)(`[^`]*`|'[^']*'|"[^"]*"|[^\s,;})\]]+)/gi;
const JSON_SECRET_KEY_PATTERN =
  /((?:"(?:password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|secret|client[_-]?secret|private[_-]?key|api[_-]?key)"|'(?:password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|secret|client[_-]?secret|private[_-]?key|api[_-]?key)')\s*:\s*)(`[^`]*`|'[^']*'|"[^"]*"|[^\s,;})\]]+)/gi;
const URL_PATTERN = /\b(?:[a-z][a-z0-9+.-]*:\/\/|mongodb(?:\+srv)?:\/\/|neo4j(?:\+s)?:\/\/)[^\s'"`]+/gi;
const SINGLE_LINE_COMMENT_PATTERN = /--.*$/gm;
const HASH_COMMENT_PATTERN = /#.*$/gm;
const BLOCK_COMMENT_PATTERN = /\/\*[\s\S]*?\*\//g;
const QUOTED_LITERAL_PATTERN = /`[^`]*`|'(?:''|[^'])*'|"(?:\\"|[^"])*"/g;
const NUMERIC_LITERAL_PATTERN = /\b\d+(?:\.\d+)?\b/g;
const WHITESPACE_PATTERN = /\s+/g;

interface CreateQueryHistoryEntryOptions {
  connection: ConnectionConfig;
  tab: QueryTab;
  query: string;
  status: QueryHistoryEntry["status"];
  durationMs: number;
  result?: QueryExecutionResult;
  errorMessage?: string;
  includeRedactedPreview: boolean;
  executedAt?: string;
  id?: string;
}

export function createQueryHistoryEntry({
  connection,
  tab,
  query,
  status,
  durationMs,
  result,
  errorMessage,
  includeRedactedPreview,
  executedAt = new Date().toISOString(),
  id = crypto.randomUUID(),
}: CreateQueryHistoryEntryOptions): QueryHistoryEntry {
  const rowCounts = result
    ? result.resultSets.map((resultSet) =>
        "rowCount" in resultSet.result ? resultSet.result.rowCount : null,
      )
    : [];

  return {
    id,
    connectionId: connection.id,
    connectionName: connection.name,
    connectionKind: connection.kind,
    executedAt,
    durationMs: Math.max(0, Math.round(durationMs)),
    resultSetCount: result?.resultSets.length ?? 0,
    rowCounts,
    status,
    ...(includeRedactedPreview ? { preview: redactQueryPreview(query) } : {}),
    ...(errorMessage ? { errorMessage: redactQueryPreview(errorMessage) } : {}),
    source: createQueryHistorySourceRef(tab),
  };
}

export function appendQueryHistoryEntry(
  settings: QueryHistorySettings,
  entry: QueryHistoryEntry,
  now = new Date(),
): QueryHistorySettings {
  if (!settings.enabled) {
    return {
      ...settings,
      entries: [],
    };
  }

  return normalizeQueryHistorySettings(
    {
      ...settings,
      entries: [entry, ...settings.entries.filter((existing) => existing.id !== entry.id)],
    },
    now,
  );
}

export function clearQueryHistory(
  settings: QueryHistorySettings,
): QueryHistorySettings {
  return {
    ...settings,
    entries: [],
  };
}

export function normalizeQueryHistorySettings(
  value: unknown,
  now = new Date(),
): QueryHistorySettings {
  const input = isRecord(value) ? value : {};
  const enabled =
    typeof input.enabled === "boolean"
      ? input.enabled
      : DEFAULT_QUERY_HISTORY_SETTINGS.enabled;
  const includeRedactedPreview =
    typeof input.includeRedactedPreview === "boolean"
      ? input.includeRedactedPreview
      : DEFAULT_QUERY_HISTORY_SETTINGS.includeRedactedPreview;
  const maxEntries = normalizeIntegerInRange(
    input.maxEntries,
    MIN_QUERY_HISTORY_ENTRIES,
    MAX_QUERY_HISTORY_ENTRIES,
    DEFAULT_QUERY_HISTORY_SETTINGS.maxEntries,
  );
  const maxAgeDays = normalizeIntegerInRange(
    input.maxAgeDays,
    MIN_QUERY_HISTORY_AGE_DAYS,
    MAX_QUERY_HISTORY_AGE_DAYS,
    DEFAULT_QUERY_HISTORY_SETTINGS.maxAgeDays,
  );

  return {
    enabled,
    includeRedactedPreview,
    maxEntries,
    maxAgeDays,
    entries: enabled
      ? pruneQueryHistoryEntries(
          Array.isArray(input.entries) ? input.entries.flatMap(normalizeEntry) : [],
          maxEntries,
          maxAgeDays,
          now,
        )
      : [],
  };
}

export function pruneQueryHistoryEntries(
  entries: QueryHistoryEntry[],
  maxEntries: number,
  maxAgeDays: number,
  now = new Date(),
): QueryHistoryEntry[] {
  const cutoff = now.getTime() - maxAgeDays * DAY_MS;

  return entries
    .filter((entry) => Date.parse(entry.executedAt) >= cutoff)
    .sort((left, right) => Date.parse(right.executedAt) - Date.parse(left.executedAt))
    .slice(0, maxEntries);
}

export function redactQueryPreview(query: string): string {
  const redacted = query
    .replace(BLOCK_COMMENT_PATTERN, "/* [comment] */")
    .replace(SINGLE_LINE_COMMENT_PATTERN, "-- [comment]")
    .replace(HASH_COMMENT_PATTERN, "# [comment]")
    .replace(JSON_SECRET_KEY_PATTERN, "$1[redacted]")
    .replace(SECRET_KEY_PATTERN, "$1[redacted]")
    .replace(URL_PATTERN, "[url]")
    .replace(QUOTED_LITERAL_PATTERN, "[literal]")
    .replace(NUMERIC_LITERAL_PATTERN, "[number]")
    .replace(WHITESPACE_PATTERN, " ")
    .trim();

  return redacted.length > MAX_PREVIEW_LENGTH
    ? `${redacted.slice(0, MAX_PREVIEW_LENGTH - 1)}...`
    : redacted;
}

function createQueryHistorySourceRef(tab: QueryTab): QueryHistorySourceRef {
  if (tab.source.kind === "file") {
    return {
      kind: "file",
      tabId: tab.id,
      tabTitle: tab.title,
      path: tab.source.path,
    };
  }

  return {
    kind: "scratchpad",
    tabId: tab.id,
    tabTitle: tab.title,
  };
}

function normalizeEntry(value: unknown): QueryHistoryEntry[] {
  if (!isRecord(value)) {
    return [];
  }

  const id = normalizeNonEmptyString(value.id);
  const connectionId = normalizeNonEmptyString(value.connectionId);
  const connectionName = normalizeNonEmptyString(value.connectionName);
  const executedAt = normalizeTimestamp(value.executedAt);
  const source = normalizeSource(value.source);

  if (!id || !connectionId || !connectionName || !executedAt || !source) {
    return [];
  }

  const connectionKind =
    value.connectionKind === "postgresql" ||
    value.connectionKind === "sqlite" ||
    value.connectionKind === "mongodb" ||
    value.connectionKind === "neo4j" ||
    value.connectionKind === "azuresql"
      ? value.connectionKind
      : undefined;
  const status =
    value.status === "success" || value.status === "failure"
      ? value.status
      : undefined;

  if (!connectionKind || !status) {
    return [];
  }

  return [
    {
      id,
      connectionId,
      connectionName,
      connectionKind,
      executedAt,
      durationMs: normalizeIntegerInRange(value.durationMs, 0, Number.MAX_SAFE_INTEGER, 0),
      resultSetCount: normalizeIntegerInRange(
        value.resultSetCount,
        0,
        Number.MAX_SAFE_INTEGER,
        0,
      ),
      rowCounts: Array.isArray(value.rowCounts)
        ? value.rowCounts.map((entry) =>
            typeof entry === "number" && Number.isFinite(entry) && entry >= 0
              ? Math.round(entry)
              : null,
          )
        : [],
      status,
      ...(typeof value.preview === "string" && value.preview.length > 0
        ? { preview: value.preview.slice(0, MAX_PREVIEW_LENGTH) }
        : {}),
      ...(typeof value.errorMessage === "string" && value.errorMessage.length > 0
        ? { errorMessage: value.errorMessage.slice(0, MAX_PREVIEW_LENGTH) }
        : {}),
      source,
    },
  ];
}

function normalizeSource(value: unknown): QueryHistorySourceRef | null {
  if (!isRecord(value)) {
    return null;
  }

  const tabId = normalizeNonEmptyString(value.tabId);
  const tabTitle = normalizeNonEmptyString(value.tabTitle);

  if (!tabId || !tabTitle) {
    return null;
  }

  if (value.kind === "file") {
    const path = normalizeNonEmptyString(value.path);
    return path
      ? {
          kind: "file",
          tabId,
          tabTitle,
          path,
        }
      : null;
  }

  return value.kind === "scratchpad"
    ? {
        kind: "scratchpad",
        tabId,
        tabTitle,
      }
    : null;
}

function normalizeTimestamp(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) {
    return null;
  }

  return Number.isNaN(Date.parse(value)) ? null : value;
}

function normalizeNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function normalizeIntegerInRange(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(Math.max(Math.round(value), min), max);
  }

  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
