export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type DatabaseKind = "postgresql" | "sqlite" | "mongodb" | "neo4j";

interface BaseConnection {
  id: string;
  name: string;
  kind: DatabaseKind;
}

export interface PostgreSqlConnection extends BaseConnection {
  kind: "postgresql";
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl: boolean;
}

export interface SqliteConnection extends BaseConnection {
  kind: "sqlite";
  filePath: string;
}

export interface MongoDbConnection extends BaseConnection {
  kind: "mongodb";
  connectionString: string;
  database?: string;
}

export interface Neo4jConnection extends BaseConnection {
  kind: "neo4j";
  uri: string;
  username: string;
  password: string;
  database?: string;
}

export type ConnectionConfig =
  | PostgreSqlConnection
  | SqliteConnection
  | MongoDbConnection
  | Neo4jConnection;

export interface StoredConnections {
  version: 1;
  connections: ConnectionConfig[];
}

export type SchemaNodeKind =
  | "database"
  | "schema"
  | "table"
  | "view"
  | "function"
  | "collection"
  | "label"
  | "relationshipType";

export interface SchemaNode {
  id: string;
  label: string;
  kind: SchemaNodeKind;
  leaf: boolean;
  path: string[];
  description?: string;
  meta?: Record<string, string>;
}

export interface QueryTab {
  id: string;
  title: string;
  connectionId?: string;
  query: string;
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
}

export interface ResultSummary {
  rows?: number;
  details?: JsonValue;
}

export interface SqlResultColumn {
  key: string;
  name: string;
  dataType: string;
  nullable?: boolean | null;
}

export interface TableQueryResult {
  kind: "table";
  columns: SqlResultColumn[];
  rows: Record<string, JsonValue>[];
  rowCount: number;
  executionTimeMs: number;
  message?: string;
}

export interface DocumentQueryResult {
  kind: "documents";
  documents: JsonValue[];
  rowCount: number;
  executionTimeMs: number;
  summary?: ResultSummary;
}

export interface MessageQueryResult {
  kind: "message";
  message: string;
  executionTimeMs: number;
  summary?: ResultSummary;
}

export type QueryExecutionResult =
  | TableQueryResult
  | DocumentQueryResult
  | MessageQueryResult;
