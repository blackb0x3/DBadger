import { subscribeToLogs, type LogEntry, type LogLevel, type LogPayload } from "./logger";

export type DiagnosticsLogSource = "frontend" | "backend";

export interface DiagnosticsLogEntry extends LogEntry {
  id: string;
  source: DiagnosticsLogSource;
  workflow: string;
}

export interface ParsedBackendLog {
  level: LogLevel;
  workflow: string;
  event: string;
  payload?: LogPayload;
}

type DiagnosticsLogListener = () => void;

const DEFAULT_MAX_ENTRIES = 1000;
const MAX_BACKEND_MESSAGE_LENGTH = 500;
const listeners = new Set<DiagnosticsLogListener>();
let entries: DiagnosticsLogEntry[] = [];
let maxEntries = DEFAULT_MAX_ENTRIES;
let nextEntryId = 1;

subscribeToLogs((entry) => {
  appendDiagnosticsEntry({
    ...entry,
    id: createDiagnosticsLogId(),
    source: "frontend",
    workflow: workflowFromEvent(entry.event),
  });
});

export function getDiagnosticsLogEntries() {
  return entries;
}

export function subscribeDiagnosticsLogs(listener: DiagnosticsLogListener) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function recordBackendLog(record: {
  level?: unknown;
  message?: unknown;
  timestamp?: unknown;
}) {
  const parsed = parseBackendLogRecord(record);
  if (isBackendChildSchemaLog(parsed)) {
    return;
  }

  appendDiagnosticsEntry({
    level: parsed.level,
    event: parsed.event,
    payload: parsed.payload,
    timestamp:
      typeof record.timestamp === "string" && record.timestamp.length > 0
        ? record.timestamp
        : new Date().toISOString(),
    id: createDiagnosticsLogId(),
    source: "backend",
    workflow: parsed.workflow,
  });
}

export function clearDiagnosticsLogEntries(
  predicate?: (entry: DiagnosticsLogEntry) => boolean,
) {
  entries = predicate ? entries.filter((entry) => !predicate(entry)) : [];
  notifyDiagnosticsListeners();
}

export function configureDiagnosticsLogBuffer(limit: number) {
  maxEntries =
    Number.isFinite(limit) && limit > 0
      ? Math.max(1, Math.floor(limit))
      : DEFAULT_MAX_ENTRIES;

  if (entries.length > maxEntries) {
    entries = entries.slice(0, maxEntries);
    notifyDiagnosticsListeners();
  }
}

export function resetDiagnosticsLogsForTests() {
  entries = [];
  nextEntryId = 1;
  maxEntries = DEFAULT_MAX_ENTRIES;
  notifyDiagnosticsListeners();
}

export function parseBackendLogRecord(record: {
  level?: unknown;
  message?: unknown;
}): ParsedBackendLog {
  const rawMessage =
    typeof record.message === "string"
      ? record.message
      : record.message === undefined || record.message === null
        ? ""
        : String(record.message);
  const { message, level: prefixedLevel } = stripBackendLogPrefix(rawMessage);
  const level = normalizeBackendLogLevel(record.level ?? prefixedLevel);

  return parseKnownBackendLogMessage(level, message) ?? {
    level,
    workflow: "backend",
    event: "backend.log",
    payload: {
      message: truncateBackendMessage(message),
    },
  };
}

function stripBackendLogPrefix(message: string): {
  message: string;
  level?: string;
} {
  const match = message.match(
    /^\[[^\]]+\]\[[^\]]+\]\[[^\]]+\]\[(TRACE|DEBUG|INFO|WARN|ERROR)\]\s+(.*)$/i,
  );

  if (!match) {
    return { message };
  }

  return {
    level: match[1],
    message: match[2] ?? "",
  };
}

function isBackendChildSchemaLog(entry: ParsedBackendLog) {
  return (
    entry.workflow === "schema" &&
    typeof entry.payload?.nodeId === "string" &&
    entry.payload.nodeId.length > 0
  );
}

function appendDiagnosticsEntry(entry: DiagnosticsLogEntry) {
  entries = [entry, ...entries].slice(0, maxEntries);
  notifyDiagnosticsListeners();
}

function notifyDiagnosticsListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function createDiagnosticsLogId() {
  const id = `diagnostics-log-${nextEntryId}`;
  nextEntryId += 1;
  return id;
}

function workflowFromEvent(event: string) {
  const [workflow] = event.split(".");
  return workflow && workflow.length > 0 ? workflow : "app";
}

function normalizeBackendLogLevel(level: unknown): LogLevel {
  if (typeof level === "string") {
    const normalized = level.toLowerCase();
    if (
      normalized === "debug" ||
      normalized === "info" ||
      normalized === "warn" ||
      normalized === "error"
    ) {
      return normalized;
    }
  }

  if (typeof level === "number") {
    if (level >= 5) return "error";
    if (level >= 4) return "warn";
    if (level >= 3) return "info";
    return "debug";
  }

  return "info";
}

function parseKnownBackendLogMessage(
  level: LogLevel,
  message: string,
): ParsedBackendLog | undefined {
  const connectionCommand = message.match(
    /^(test_connection|fetch_schema|execute_query) (start|success|failed): (SafeConnectionMetadata \{.*\})(?:; (.*))?$/,
  );

  if (connectionCommand) {
    const [, command, status, metadataText, detailsText] = connectionCommand;
    return {
      level,
      workflow: backendWorkflow(command),
      event: `${backendWorkflow(command)}.${backendStatusEvent(status)}`,
      payload: {
        ...parseSafeConnectionMetadata(metadataText),
        ...parseBackendDetails(detailsText),
      },
    };
  }

  const cancelQuery = message.match(
    /^cancel_query (requested|aborted running query|no running query): tab_id=(.*)$/,
  );

  if (cancelQuery) {
    const [, status, tabId] = cancelQuery;
    return {
      level,
      workflow: "query",
      event: `query.cancel.${cancelQueryEvent(status)}`,
      payload: { tabId },
    };
  }

  const clearPool = message.match(/^clear_connection_pool: connection_id=(.*)$/);
  if (clearPool) {
    return {
      level,
      workflow: "connection",
      event: "connection.pool.clear",
      payload: { connectionId: clearPool[1] },
    };
  }

  if (message === "dbadger backend starting") {
    return {
      level,
      workflow: "app",
      event: "app.backend.start",
    };
  }

  return undefined;
}

function backendWorkflow(command: string | undefined) {
  switch (command) {
    case "test_connection":
      return "connection";
    case "fetch_schema":
      return "schema";
    case "execute_query":
      return "query";
    default:
      return "backend";
  }
}

function backendStatusEvent(status: string | undefined) {
  switch (status) {
    case "start":
      return "start";
    case "success":
      return "success";
    case "failed":
      return "failed";
    default:
      return "log";
  }
}

function cancelQueryEvent(status: string | undefined) {
  switch (status) {
    case "requested":
      return "requested";
    case "aborted running query":
      return "aborted";
    case "no running query":
      return "notRunning";
    default:
      return "log";
  }
}

function parseSafeConnectionMetadata(metadataText: string | undefined): LogPayload {
  if (!metadataText) {
    return {};
  }

  return {
    connectionId: matchMetadataString(metadataText, "id"),
    connectionName: matchMetadataString(metadataText, "name"),
    databaseKind: matchMetadataString(metadataText, "kind"),
    endpoint: matchMetadataOption(metadataText, "endpoint"),
    database: matchMetadataOption(metadataText, "database"),
    authMode: matchMetadataOption(metadataText, "auth_mode"),
  };
}

function parseBackendDetails(detailsText: string | undefined): LogPayload {
  if (!detailsText) {
    return {};
  }

  const details: LogPayload = {};
  const pairs = detailsText.split("; ");

  for (const pair of pairs) {
    const separator = pair.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const key = pair.slice(0, separator);
    const value = pair.slice(separator + 1);

    if (!isSafeBackendDetailKey(key)) {
      continue;
    }

    details[toCamelCase(key)] = parseBackendDetailValue(value);
  }

  return details;
}

function isSafeBackendDetailKey(key: string) {
  return new Set([
    "node_id",
    "node_kind",
    "tab_id",
    "query_length",
    "row_limit",
    "parameter_count",
    "result_set_count",
    "execution_time_ms",
    "node_count",
    "code",
  ]).has(key);
}

function parseBackendDetailValue(value: string): string | number | null {
  if (value === "None") {
    return null;
  }

  const someString = value.match(/^Some\("(.*)"\)$/);
  if (someString) {
    return someString[1] ?? "";
  }

  const someNumber = value.match(/^Some\((\d+)\)$/);
  if (someNumber) {
    return Number(someNumber[1]);
  }

  if (/^\d+$/.test(value)) {
    return Number(value);
  }

  return value;
}

function matchMetadataString(metadataText: string, key: string) {
  return metadataText.match(new RegExp(`${key}: "([^"]*)"`))?.[1];
}

function matchMetadataOption(metadataText: string, key: string) {
  const some = metadataText.match(new RegExp(`${key}: Some\\("([^"]*)"\\)`))?.[1];
  if (some !== undefined) {
    return some;
  }

  return null;
}

function truncateBackendMessage(message: string) {
  return message.length > MAX_BACKEND_MESSAGE_LENGTH
    ? `${message.slice(0, MAX_BACKEND_MESSAGE_LENGTH)}...`
    : message;
}

function toCamelCase(value: string) {
  return value.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}
