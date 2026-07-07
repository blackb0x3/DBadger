import type {
  ConnectionConfig,
  GraphResultData,
  JsonValue,
  QueryExecutionResult,
  QueryHistoryEntry,
  QueryHistorySettings,
  QueryLogEntry,
  QueryResultSet,
  QueryResultSetData,
  ResultSummary,
  SqlResultColumn,
} from "../types";

export const QUERY_HISTORY_RESULT_ROW_LIMIT = 100;

export const DEFAULT_QUERY_HISTORY_SETTINGS: QueryHistorySettings = {
  enabled: true,
  recordQueryText: true,
  recordResultSnapshots: true,
  snapshotRowLimit: QUERY_HISTORY_RESULT_ROW_LIMIT,
  recordFailedQueries: true,
  maxEntries: 500,
  maxAgeDays: 30,
  entries: [],
};

const MIN_QUERY_HISTORY_ENTRIES = 10;
const MAX_QUERY_HISTORY_ENTRIES = 5000;
const MIN_QUERY_HISTORY_AGE_DAYS = 1;
const MAX_QUERY_HISTORY_AGE_DAYS = 365;
const MIN_QUERY_HISTORY_SNAPSHOT_ROWS = 0;
const MAX_QUERY_HISTORY_SNAPSHOT_ROWS = 1000;
const MAX_ERROR_LENGTH = 240;
const DAY_MS = 24 * 60 * 60 * 1000;

const SECRET_KEY_PATTERN =
  /((?:password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|secret|client[_-]?secret|private[_-]?key|api[_-]?key)\s*[:=]\s*)(`[^`]*`|'[^']*'|"[^"]*"|[^\s,;})\]]+)/gi;
const JSON_SECRET_KEY_PATTERN =
  /((?:"(?:password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|secret|client[_-]?secret|private[_-]?key|api[_-]?key)"|'(?:password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|secret|client[_-]?secret|private[_-]?key|api[_-]?key)')\s*:\s*)(`[^`]*`|'[^']*'|"[^"]*"|[^\s,;})\]]+)/gi;
const URL_PATTERN = /\b(?:[a-z][a-z0-9+.-]*:\/\/|mongodb(?:\+srv)?:\/\/|mysql:\/\/|mariadb:\/\/|neo4j(?:\+s)?:\/\/)[^\s'"`]+/gi;
const SINGLE_LINE_COMMENT_PATTERN = /--.*$/gm;
const HASH_COMMENT_PATTERN = /#.*$/gm;
const BLOCK_COMMENT_PATTERN = /\/\*[\s\S]*?\*\//g;
const QUOTED_LITERAL_PATTERN = /`[^`]*`|'(?:''|[^'])*'|"(?:\\"|[^"])*"/g;
const NUMERIC_LITERAL_PATTERN = /\b\d+(?:\.\d+)?\b/g;
const WHITESPACE_PATTERN = /\s+/g;

interface CreateQueryHistoryEntryOptions {
  connection: ConnectionConfig;
  query: string;
  status: QueryHistoryEntry["status"];
  durationMs: number;
  result?: QueryExecutionResult;
  errorMessage?: string;
  executedAt?: string;
  id?: string;
  settings?: QueryHistorySettings;
}

export function createQueryHistoryEntry({
  connection,
  query,
  status,
  durationMs,
  result,
  errorMessage,
  executedAt = new Date().toISOString(),
  id = crypto.randomUUID(),
  settings = DEFAULT_QUERY_HISTORY_SETTINGS,
}: CreateQueryHistoryEntryOptions): QueryHistoryEntry {
  const shouldRecordSnapshot = settings.recordResultSnapshots && Boolean(result);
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
    query: settings.recordQueryText ? query : "",
    executedAt,
    durationMs: Math.max(0, Math.round(durationMs)),
    resultSetCount: result?.resultSets.length ?? 0,
    rowCounts,
    status,
    ...(shouldRecordSnapshot
      ? {
          result: createQueryHistoryResultSnapshot(
            result!,
            settings.snapshotRowLimit,
          ),
        }
      : {}),
    ...(errorMessage ? { errorMessage: redactQueryPreview(errorMessage) } : {}),
  };
}

export function createQueryHistoryResultSnapshot(
  result: QueryExecutionResult,
  rowLimit = QUERY_HISTORY_RESULT_ROW_LIMIT,
): QueryExecutionResult {
  const boundedRowLimit = normalizeIntegerInRange(
    rowLimit,
    MIN_QUERY_HISTORY_SNAPSHOT_ROWS,
    MAX_QUERY_HISTORY_SNAPSHOT_ROWS,
    QUERY_HISTORY_RESULT_ROW_LIMIT,
  );
  return {
    executionTimeMs: Math.max(0, Math.round(result.executionTimeMs)),
    logs: result.logs.map((log) => ({ ...log })),
    resultSets: result.resultSets.map((resultSet) => ({
      ...resultSet,
      result: sampleResultSetData(resultSet.result, boundedRowLimit),
    })),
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
  const recordQueryText =
    typeof input.recordQueryText === "boolean"
      ? input.recordQueryText
      : DEFAULT_QUERY_HISTORY_SETTINGS.recordQueryText;
  const recordResultSnapshots =
    typeof input.recordResultSnapshots === "boolean"
      ? input.recordResultSnapshots
      : DEFAULT_QUERY_HISTORY_SETTINGS.recordResultSnapshots;
  const snapshotRowLimit = normalizeIntegerInRange(
    input.snapshotRowLimit,
    MIN_QUERY_HISTORY_SNAPSHOT_ROWS,
    MAX_QUERY_HISTORY_SNAPSHOT_ROWS,
    DEFAULT_QUERY_HISTORY_SETTINGS.snapshotRowLimit,
  );
  const recordFailedQueries =
    typeof input.recordFailedQueries === "boolean"
      ? input.recordFailedQueries
      : DEFAULT_QUERY_HISTORY_SETTINGS.recordFailedQueries;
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
    recordQueryText,
    recordResultSnapshots,
    snapshotRowLimit,
    recordFailedQueries,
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

  return redacted.length > MAX_ERROR_LENGTH
    ? `${redacted.slice(0, MAX_ERROR_LENGTH - 1)}...`
    : redacted;
}

function sampleResultSetData(
  result: QueryResultSetData,
  rowLimit: number,
): QueryResultSetData {
  switch (result.kind) {
    case "table":
      return {
        ...result,
        rows: result.rows.slice(0, rowLimit),
      };
    case "documents":
      return {
        ...result,
        documents: result.documents.slice(0, rowLimit),
      };
    case "message":
      return { ...result };
  }
}

function normalizeEntry(value: unknown): QueryHistoryEntry[] {
  if (!isRecord(value)) {
    return [];
  }

  const id = normalizeNonEmptyString(value.id);
  const connectionId = normalizeNonEmptyString(value.connectionId);
  const connectionName = normalizeNonEmptyString(value.connectionName);
  const query = typeof value.query === "string" ? value.query : undefined;
  const executedAt = normalizeTimestamp(value.executedAt);

  if (!id || !connectionId || !connectionName || query === undefined || !executedAt) {
    return [];
  }

  const connectionKind =
    value.connectionKind === "postgresql" ||
    value.connectionKind === "mysql" ||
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

  const result = normalizeQueryExecutionResult(value.result);

  if (status === "success" && !result) {
    return [];
  }

  return [
    {
      id,
      connectionId,
      connectionName,
      connectionKind,
      query,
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
      ...(result ? { result: createQueryHistoryResultSnapshot(result) } : {}),
      ...(typeof value.errorMessage === "string" && value.errorMessage.length > 0
        ? { errorMessage: value.errorMessage.slice(0, MAX_ERROR_LENGTH) }
        : {}),
    },
  ];
}

function normalizeQueryExecutionResult(value: unknown): QueryExecutionResult | null {
  if (!isRecord(value) || !Array.isArray(value.resultSets)) {
    return null;
  }

  return {
    executionTimeMs: normalizeIntegerInRange(
      value.executionTimeMs,
      0,
      Number.MAX_SAFE_INTEGER,
      0,
    ),
    logs: Array.isArray(value.logs) ? value.logs.flatMap(normalizeLogEntry) : [],
    resultSets: value.resultSets.flatMap(normalizeResultSet),
  };
}

function normalizeResultSet(value: unknown): QueryResultSet[] {
  if (!isRecord(value)) {
    return [];
  }

  const id = normalizeNonEmptyString(value.id);
  const label = normalizeNonEmptyString(value.label);
  const result = normalizeResultSetData(value.result);

  return id && label && result ? [{ id, label, result }] : [];
}

function normalizeResultSetData(value: unknown): QueryResultSetData | null {
  if (!isRecord(value)) {
    return null;
  }

  switch (value.kind) {
    case "table":
      return {
        kind: "table",
        columns: Array.isArray(value.columns)
          ? value.columns.flatMap(normalizeSqlResultColumn)
          : [],
        rows: Array.isArray(value.rows)
          ? value.rows.flatMap(normalizeJsonRecord).slice(0, QUERY_HISTORY_RESULT_ROW_LIMIT)
          : [],
        rowCount: normalizeIntegerInRange(value.rowCount, 0, Number.MAX_SAFE_INTEGER, 0),
        ...(typeof value.message === "string" || value.message === null
          ? { message: value.message }
          : {}),
      };
    case "documents":
      return {
        kind: "documents",
        documents: Array.isArray(value.documents)
          ? value.documents.filter(isJsonValue).slice(0, QUERY_HISTORY_RESULT_ROW_LIMIT)
          : [],
        rowCount: normalizeIntegerInRange(value.rowCount, 0, Number.MAX_SAFE_INTEGER, 0),
        summary: normalizeResultSummary(value.summary),
        graph: normalizeGraphResultData(value.graph),
      };
    case "message": {
      const message = normalizeNonEmptyString(value.message);
      return message
        ? {
            kind: "message",
            message,
            summary: normalizeResultSummary(value.summary),
          }
        : null;
    }
    default:
      return null;
  }
}

function normalizeSqlResultColumn(value: unknown): SqlResultColumn[] {
  if (!isRecord(value)) {
    return [];
  }

  const key = normalizeNonEmptyString(value.key);
  const name = normalizeNonEmptyString(value.name);
  const dataType = normalizeNonEmptyString(value.dataType);

  return key && name && dataType
    ? [
        {
          key,
          name,
          dataType,
          nullable:
            typeof value.nullable === "boolean" || value.nullable === null
              ? value.nullable
              : undefined,
        },
      ]
    : [];
}

function normalizeLogEntry(value: unknown): QueryLogEntry[] {
  if (!isRecord(value)) {
    return [];
  }

  const id = normalizeNonEmptyString(value.id);
  const title = normalizeNonEmptyString(value.title);
  const tone =
    value.tone === "info" || value.tone === "success" || value.tone === "error"
      ? value.tone
      : null;

  return id && title && tone
    ? [
        {
          id,
          tone,
          title,
          message:
            typeof value.message === "string" || value.message === null
              ? value.message
              : undefined,
          statementIndex:
            typeof value.statementIndex === "number" || value.statementIndex === null
              ? value.statementIndex
              : undefined,
        },
      ]
    : [];
}

function normalizeResultSummary(value: unknown): ResultSummary | null {
  if (!isRecord(value)) {
    return null;
  }

  return {
    rows:
      typeof value.rows === "number" && Number.isFinite(value.rows)
        ? Math.max(0, Math.round(value.rows))
        : typeof value.rows === "undefined"
          ? undefined
          : null,
    details: isJsonValue(value.details) ? value.details : null,
  };
}

function normalizeGraphResultData(value: unknown): GraphResultData | null {
  if (!isRecord(value)) {
    return null;
  }

  return {
    nodes: Array.isArray(value.nodes)
      ? value.nodes.flatMap((node) => {
          if (!isRecord(node)) {
            return [];
          }
          const id = normalizeNonEmptyString(node.id);
          return id
            ? [{
                id,
                labels: Array.isArray(node.labels)
                  ? node.labels.filter((label): label is string => typeof label === "string")
                  : [],
                properties: normalizeJsonRecord(node.properties)[0] ?? {},
              }]
            : [];
        })
      : [],
    edges: Array.isArray(value.edges)
      ? value.edges.flatMap((edge) => {
          if (!isRecord(edge)) {
            return [];
          }
          const id = normalizeNonEmptyString(edge.id);
          const type = normalizeNonEmptyString(edge.type);
          const startNodeId = normalizeNonEmptyString(edge.startNodeId);
          const endNodeId = normalizeNonEmptyString(edge.endNodeId);
          return id && type && startNodeId && endNodeId
            ? [{
                id,
                type,
                startNodeId,
                endNodeId,
                properties: normalizeJsonRecord(edge.properties)[0] ?? {},
              }]
            : [];
        })
      : [],
  };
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

function normalizeJsonRecord(value: unknown): Record<string, JsonValue>[] {
  if (!isRecord(value)) {
    return [];
  }

  const entries = Object.entries(value).filter((entry): entry is [string, JsonValue] =>
    isJsonValue(entry[1]),
  );
  return [Object.fromEntries(entries)];
}

function isJsonValue(value: unknown): value is JsonValue {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "number" ||
    typeof value === "string"
  ) {
    return typeof value !== "number" || Number.isFinite(value);
  }

  if (Array.isArray(value)) {
    return value.every(isJsonValue);
  }

  if (isRecord(value)) {
    return Object.values(value).every(isJsonValue);
  }

  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
