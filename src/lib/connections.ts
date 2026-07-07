import {
  BaseDirectory,
  exists,
  mkdir,
  readTextFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";

import type {
  AzureSqlAuth,
  ConnectionConfig,
  MySqlSslMode,
  StoredConnections,
} from "../types";

const CONNECTIONS_DIR = "dbadger";
const CONNECTIONS_FILE = `${CONNECTIONS_DIR}/connections.json`;

const EMPTY_STORE: StoredConnections = {
  version: 1,
  connections: [],
};

export async function loadConnections(): Promise<ConnectionConfig[]> {
  await ensureStorageDir();
  const hasConnectionsFile = await exists(CONNECTIONS_FILE, {
    baseDir: BaseDirectory.AppConfig,
  });

  if (!hasConnectionsFile) {
    await writeTextFile(
      CONNECTIONS_FILE,
      JSON.stringify(EMPTY_STORE, null, 2),
      { baseDir: BaseDirectory.AppConfig },
    );
    return [];
  }

  const raw = await readTextFile(CONNECTIONS_FILE, {
    baseDir: BaseDirectory.AppConfig,
  });
  const parsed: unknown = JSON.parse(raw);
  if (!isValidStoredConnections(parsed)) {
    return [];
  }

  return parsed.connections.map(normalizeConnection);
}

export async function saveConnections(
  connections: ConnectionConfig[],
): Promise<void> {
  await ensureStorageDir();
  const payload: StoredConnections = {
    version: 1,
    connections,
  };

  await writeTextFile(CONNECTIONS_FILE, JSON.stringify(payload, null, 2), {
    baseDir: BaseDirectory.AppConfig,
  });
}

async function ensureStorageDir() {
  await mkdir(CONNECTIONS_DIR, {
    baseDir: BaseDirectory.AppConfig,
    recursive: true,
  });
}

function isValidStoredConnections(data: unknown): data is StoredConnections {
  if (typeof data !== "object" || data === null) return false;
  const obj = data as Record<string, unknown>;
  if (obj.version !== 1) return false;
  if (!Array.isArray(obj.connections)) return false;
  return obj.connections.every(
    (entry: unknown) =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as Record<string, unknown>).id === "string" &&
      typeof (entry as Record<string, unknown>).name === "string" &&
      typeof (entry as Record<string, unknown>).kind === "string",
  );
}

function normalizeConnection(connection: ConnectionConfig): ConnectionConfig {
  if (connection.kind === "mysql") {
    return {
      ...connection,
      sslMode: normalizeMySqlSslMode(connection.sslMode),
    };
  }

  if (connection.kind !== "azuresql") {
    return connection;
  }

  const legacyConnection = connection as {
    id: string;
    name: string;
    kind: "azuresql";
    server: string;
    port: number;
    database: string;
    encrypt: boolean;
    trustServerCertificate: boolean;
    schemaVisibility?: "dboOnly" | "all";
    auth?: {
      mode: "sql" | "entraDeveloper" | "entraServicePrincipal" | "entraManagedIdentity";
      username?: string;
      password?: string;
      tenantId?: string;
      clientId?: string;
      clientSecret?: string;
    };
    username?: string;
    password?: string;
  };

  return {
    id: legacyConnection.id,
    name: legacyConnection.name,
    kind: "azuresql",
    server: legacyConnection.server,
    port: legacyConnection.port,
    database: legacyConnection.database,
    encrypt: legacyConnection.encrypt,
    trustServerCertificate: legacyConnection.trustServerCertificate,
    schemaVisibility:
      legacyConnection.schemaVisibility === "all" ? "all" : "dboOnly",
    auth: normalizeAzureSqlAuth(legacyConnection),
  };
}

function normalizeMySqlSslMode(value: unknown): MySqlSslMode {
  return value === "disabled" || value === "required" ? value : "preferred";
}

function normalizeAzureSqlAuth(connection: {
  auth?: {
    mode: "sql" | "entraDeveloper" | "entraServicePrincipal" | "entraManagedIdentity";
    username?: string;
    password?: string;
    tenantId?: string;
    clientId?: string;
    clientSecret?: string;
  };
  username?: string;
  password?: string;
}): AzureSqlAuth {
  switch (connection.auth?.mode) {
    case "entraDeveloper":
      return { mode: "entraDeveloper" };
    case "entraServicePrincipal":
      return {
        mode: "entraServicePrincipal",
        tenantId: connection.auth.tenantId ?? "",
        clientId: connection.auth.clientId ?? "",
        clientSecret: connection.auth.clientSecret ?? "",
      };
    case "entraManagedIdentity":
      return {
        mode: "entraManagedIdentity",
        clientId: connection.auth.clientId || undefined,
      };
    case "sql":
      return {
        mode: "sql",
        username: connection.auth.username ?? "",
        password: connection.auth.password ?? "",
      };
    default:
      return {
        mode: "sql",
        username: connection.username ?? "",
        password: connection.password ?? "",
      };
  }
}
