import type { ConnectionConfig, DatabaseKind, QueryTab } from "../types";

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

export function getLanguageForConnection(
  connection?: ConnectionConfig,
): string {
  if (!connection) {
    return "sql";
  }

  switch (connection.kind) {
    case "mongodb":
      return "json";
    case "neo4j":
      return "cypher";
    default:
      return "sql";
  }
}

export function getDefaultQuery(connection?: ConnectionConfig): string {
  switch (connection?.kind) {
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

export function makeQueryTab(
  tabCount: number,
  connection?: ConnectionConfig,
): QueryTab {
  return {
    id: crypto.randomUUID(),
    title: connection ? `${connection.name} ${tabCount + 1}` : `Scratch ${tabCount + 1}`,
    connectionId: connection?.id,
    query: getDefaultQuery(connection),
  };
}

export function databaseLabel(kind: DatabaseKind): string {
  switch (kind) {
    case "postgresql":
      return "PostgreSQL";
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
