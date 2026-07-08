import type {
  ConnectionConfig,
  DatabaseKind,
  QueryTab,
  QueryTabSource,
  ScratchpadSession,
  ScratchpadTabSnapshot,
  SchemaNode,
} from "../types";

const DEFAULT_SQL_QUERY = `SELECT table_name
FROM information_schema.tables
ORDER BY table_name
LIMIT 25;`;

const DEFAULT_AZURE_SQL_QUERY = `SELECT TOP 25
  TABLE_SCHEMA,
  TABLE_NAME,
  TABLE_TYPE
FROM INFORMATION_SCHEMA.TABLES
ORDER BY TABLE_SCHEMA, TABLE_NAME;`;

const DEFAULT_SQLITE_QUERY = `SELECT name, type
FROM sqlite_schema
WHERE type IN ('table', 'view')
ORDER BY name
LIMIT 25;`;

const DEFAULT_MONGO_QUERY = `{
  "database": "sample_mflix",
  "collection": "movies",
  "operation": "find",
  "filter": {},
  "limit": 25
}`;

const DEFAULT_NEO4J_QUERY = `MATCH (n)
RETURN n
LIMIT 25`;

export const SUPPORTED_DATABASE_KINDS: DatabaseKind[] = [
  "postgresql",
  "mysql",
  "sqlite",
  "mongodb",
  "neo4j",
  "azuresql",
];

export function getLanguageForConnection(
  connection?: ConnectionConfig,
): string {
  return getLanguageForDatabaseKind(connection?.kind);
}

export function getLanguageForDatabaseKind(
  databaseKind?: DatabaseKind,
): string {
  if (!databaseKind) {
    return "sql";
  }

  switch (databaseKind) {
    case "mongodb":
      return "json";
    case "neo4j":
      return "cypher";
    default:
      return "sql";
  }
}

export function getDefaultQuery(connection?: ConnectionConfig): string {
  return getDefaultQueryForDatabaseKind(connection?.kind);
}

export function getDefaultQueryForDatabaseKind(
  databaseKind?: DatabaseKind,
): string {
  switch (databaseKind) {
    case "sqlite":
      return DEFAULT_SQLITE_QUERY;
    case "mongodb":
      return DEFAULT_MONGO_QUERY;
    case "neo4j":
      return DEFAULT_NEO4J_QUERY;
    case "azuresql":
      return DEFAULT_AZURE_SQL_QUERY;
    case "postgresql":
      return DEFAULT_SQL_QUERY;
    default:
      return DEFAULT_SQL_QUERY;
  }
}

export async function getMongoSchemaDefaultQuery(
  connection: ConnectionConfig,
  loadSchema: (connection: ConnectionConfig, node?: SchemaNode) => Promise<SchemaNode[]>,
): Promise<string> {
  if (connection.kind !== "mongodb") {
    return getDefaultQueryForDatabaseKind(connection.kind);
  }

  const databases = (await loadSchema(connection))
    .filter((node) => node.kind === "database");
  const database = chooseMongoDatabaseNode(connection.database, databases);
  if (!database) {
    throw new Error("MongoDB schema did not include a database.");
  }

  const collections = (await loadSchema(connection, database))
    .filter((node) => node.kind === "collection");
  const collection = collections[0];
  if (!collection) {
    throw new Error("MongoDB schema did not include a collection.");
  }

  const fields = (await loadSchema(connection, collection))
    .filter((node) => node.kind === "field");
  const fieldName = getMongoFieldName(fields[0]);
  const filter = fieldName
    ? { [fieldName]: { $param: makeMongoParameterName(fieldName) } }
    : {};

  return JSON.stringify({
    database: database.path[0] ?? database.label,
    collection: collection.path[1] ?? collection.label,
    operation: "find",
    filter,
    limit: 25,
  }, null, 2);
}

export function getConnectionForQueryTab(
  tab: QueryTab | undefined,
  connections: ConnectionConfig[],
): ConnectionConfig | undefined {
  if (!tab?.connectionId) {
    return undefined;
  }

  return connections.find((connection) => connection.id === tab.connectionId);
}

export function getDatabaseKindForQueryTab(
  tab: QueryTab | undefined,
  connections: ConnectionConfig[],
): DatabaseKind | undefined {
  const connection = getConnectionForQueryTab(tab, connections);
  return connection?.kind ?? tab?.databaseKind;
}

export function getLanguageForQueryTab(
  tab: QueryTab | undefined,
  connections: ConnectionConfig[],
): string {
  return getLanguageForDatabaseKind(getDatabaseKindForQueryTab(tab, connections));
}

export function getDefaultQueryForQueryTab(
  tab: QueryTab | undefined,
  connections: ConnectionConfig[],
): string {
  return getDefaultQueryForDatabaseKind(getDatabaseKindForQueryTab(tab, connections));
}

export function getDefaultQueryFileExtensionForQueryTab(tab: QueryTab) {
  switch (tab.databaseKind) {
    case "mongodb":
      return "json";
    case "neo4j":
      return "cypher";
    case "postgresql":
    case "mysql":
    case "sqlite":
    case "azuresql":
      return "sql";
    default:
      return isJsonBlock(tab.query) ? "json" : "sql";
  }
}

export function makeQueryTab(
  tabCount: number,
  connection?: ConnectionConfig,
  databaseKind?: DatabaseKind,
): QueryTab {
  const effectiveDatabaseKind = connection?.kind ?? databaseKind;

  return {
    id: crypto.randomUUID(),
    title: `Untitled ${tabCount + 1}`,
    connectionId: connection?.id,
    ...(effectiveDatabaseKind ? { databaseKind: effectiveDatabaseKind } : {}),
    query: getDefaultQueryForDatabaseKind(effectiveDatabaseKind),
    source: { kind: "scratchpad" },
  };
}

export function makeFileQueryTab(args: {
  path: string;
  title: string;
  query: string;
  connectionId?: string;
}): QueryTab {
  return {
    id: crypto.randomUUID(),
    title: args.title,
    connectionId: args.connectionId,
    query: args.query,
    source: {
      kind: "file",
      path: args.path,
    },
    savedQuery: args.query,
  };
}

export function makeScratchpadSession(
  tabs: QueryTab[],
  activeTabId?: string,
): ScratchpadSession {
  const scratchpadTabs = tabs
    .filter((tab) => !isFileQueryTab(tab))
    .map((tab) => {
      const snapshot: ScratchpadTabSnapshot = {
        id: tab.id,
        title: tab.title,
        connectionId: tab.connectionId,
        query: tab.query,
        variables: tab.variables,
      };

      if (tab.databaseKind) {
        snapshot.databaseKind = tab.databaseKind;
      }

      return snapshot;
    });
  const resolvedActiveTabId =
    activeTabId && scratchpadTabs.some((tab) => tab.id === activeTabId)
      ? activeTabId
      : scratchpadTabs[0]?.id;

  return {
    tabs: scratchpadTabs,
    activeTabId: resolvedActiveTabId,
  };
}

export function restoreScratchpadTab(
  snapshot: ScratchpadTabSnapshot,
): QueryTab {
  return {
    id: snapshot.id,
    title: snapshot.title,
    connectionId: snapshot.connectionId,
    ...(snapshot.databaseKind ? { databaseKind: snapshot.databaseKind } : {}),
    query: snapshot.query,
    source: { kind: "scratchpad" },
    variables: snapshot.variables,
  };
}

export function isFileQueryTab(tab: QueryTab): tab is QueryTab & {
  source: Extract<QueryTabSource, { kind: "file" }>;
} {
  return tab.source.kind === "file";
}

export function isQueryTabDirty(tab: QueryTab) {
  return isFileQueryTab(tab) && tab.query !== (tab.savedQuery ?? "");
}

export function shouldConfirmBeforeClosingQueryTab(tab: QueryTab) {
  return isFileQueryTab(tab)
    ? isQueryTabDirty(tab)
    : tab.query.trim().length > 0;
}

export function databaseLabel(kind: DatabaseKind): string {
  switch (kind) {
    case "postgresql":
      return "PostgreSQL";
    case "mysql":
      return "MySQL / MariaDB";
    case "sqlite":
      return "SQLite";
    case "mongodb":
      return "MongoDB";
    case "neo4j":
      return "Neo4j";
    case "azuresql":
      return "Azure SQL";
  }
}

export function isDatabaseKind(value: unknown): value is DatabaseKind {
  return SUPPORTED_DATABASE_KINDS.includes(value as DatabaseKind);
}

function isJsonBlock(query: string) {
  const trimmed = query.trim();

  if (!trimmed) {
    return false;
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    return parsed !== null && typeof parsed === "object";
  } catch {
    return false;
  }
}

function chooseMongoDatabaseNode(
  configuredDatabase: string | undefined,
  databases: SchemaNode[],
) {
  if (configuredDatabase) {
    const match = databases.find((node) =>
      node.label === configuredDatabase || node.path[0] === configuredDatabase
    );
    if (match) {
      return match;
    }
  }

  return databases[0];
}

function getMongoFieldName(field?: SchemaNode) {
  if (!field) {
    return undefined;
  }

  const pathField = field.path[2];
  const name = (pathField ?? field.label).trim();
  return name.length > 0 ? name : undefined;
}

function makeMongoParameterName(fieldName: string) {
  const normalized = fieldName
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  const name = normalized.length > 0 ? normalized : "value";

  return /^[A-Za-z_]/.test(name) ? name : `_${name}`;
}
