import type { ConnectionConfig } from "../types";

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogPayload = Record<string, unknown>;

export interface LogEntry {
  level: LogLevel;
  event: string;
  payload?: LogPayload;
  timestamp: string;
}

export type LogSink = (entry: LogEntry) => void;

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const REDACTED = "[redacted]";
let minimumLevel: LogLevel = "info";
let sink: LogSink = defaultConsoleSink;
const subscribers = new Set<LogSink>();

export const logger = {
  debug(event: string, payload?: LogPayload) {
    writeLog("debug", event, payload);
  },
  info(event: string, payload?: LogPayload) {
    writeLog("info", event, payload);
  },
  warn(event: string, payload?: LogPayload) {
    writeLog("warn", event, payload);
  },
  error(event: string, payload?: LogPayload) {
    writeLog("error", event, payload);
  },
};

export function setDebugLoggingEnabled(enabled: boolean) {
  minimumLevel = enabled ? "debug" : "info";
}

export function setLoggerSink(nextSink?: LogSink) {
  sink = nextSink ?? defaultConsoleSink;
}

export function subscribeToLogs(subscriber: LogSink) {
  subscribers.add(subscriber);

  return () => {
    subscribers.delete(subscriber);
  };
}

export function resetLoggerForTests() {
  minimumLevel = "info";
  sink = defaultConsoleSink;
}

export function redactLogPayload(payload: LogPayload): LogPayload {
  return redactValue(payload) as LogPayload;
}

export function redactConnectionMetadata(connection: ConnectionConfig): LogPayload {
  const base = {
    connectionId: connection.id,
    connectionName: connection.name,
    databaseKind: connection.kind,
  };

  switch (connection.kind) {
    case "postgresql":
      return {
        ...base,
        host: connection.host,
        port: connection.port,
        database: connection.database,
        ssl: connection.ssl,
      };
    case "mysql":
      return {
        ...base,
        host: connection.host,
        port: connection.port,
        database: connection.database,
        sslMode: connection.sslMode,
      };
    case "sqlite":
      return base;
    case "mongodb":
      return {
        ...base,
        database: connection.database,
        hasConnectionString: connection.connectionString.length > 0,
      };
    case "neo4j":
      return {
        ...base,
        database: connection.database,
        hasUri: connection.uri.length > 0,
      };
    case "azuresql":
      return {
        ...base,
        server: connection.server,
        port: connection.port,
        database: connection.database,
        encrypt: connection.encrypt,
        trustServerCertificate: connection.trustServerCertificate,
        schemaVisibility: connection.schemaVisibility,
        authMode: connection.auth.mode,
      };
  }
}

function writeLog(level: LogLevel, event: string, payload?: LogPayload) {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[minimumLevel]) {
    return;
  }

  const entry = {
    level,
    event,
    payload: payload ? redactLogPayload(payload) : undefined,
    timestamp: new Date().toISOString(),
  };

  sink(entry);

  for (const subscriber of subscribers) {
    subscriber(entry);
  }
}

function defaultConsoleSink(entry: LogEntry) {
  const method = entry.level === "debug" ? "debug" : entry.level;
  const message = `[dbadger] ${entry.event}`;

  if (entry.payload) {
    console[method](message, entry.payload);
    return;
  }

  console[method](message);
}

function redactValue(value: unknown, key?: string): unknown {
  if (shouldRedactKey(key, value)) {
    return REDACTED;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => redactValue(entry));
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }

  if (typeof value !== "object" || value === null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([entryKey, entryValue]) => [
      entryKey,
      redactValue(entryValue, entryKey),
    ]),
  );
}

function shouldRedactKey(key: string | undefined, value: unknown) {
  if (!key) {
    return typeof value === "string" && looksLikeDatabaseUrl(value);
  }

  const normalized = key.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();

  if (normalized === "secretcount") {
    return false;
  }

  if (
    normalized.includes("password") ||
    normalized.includes("secret") ||
    normalized.includes("token") ||
    normalized.includes("privatekey") ||
    normalized.includes("keychain") ||
    normalized === "variable" ||
    normalized === "variables" ||
    normalized === "variablevalue" ||
    normalized === "param" ||
    normalized === "parameter" ||
    normalized === "parameters" ||
    normalized === "parametervalue" ||
    normalized === "connectionstring"
  ) {
    return true;
  }

  if (
    normalized === "query" ||
    normalized === "querytext" ||
    normalized === "rawquery" ||
    normalized === "sql" ||
    normalized === "statement" ||
    normalized === "filecontent" ||
    normalized === "filecontents" ||
    normalized === "content" ||
    normalized === "replacementtext"
  ) {
    return true;
  }

  return (
    typeof value === "string" &&
    (normalized === "uri" || normalized === "url") &&
    looksLikeDatabaseUrl(value)
  );
}

function looksLikeDatabaseUrl(value: string) {
  return /^(mongodb(\+srv)?:\/\/|mysql:\/\/|mariadb:\/\/|neo4j(\+s|\+ssc)?:\/\/|bolt(\+s|\+ssc)?:\/\/)/i.test(
    value,
  );
}
