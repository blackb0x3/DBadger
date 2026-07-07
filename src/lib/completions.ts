import type { ConnectionConfig, SchemaNode, SchemaNodeKind } from "../types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CompletionEntity {
  label: string;
  kind: SchemaNodeKind;
  detail: string;
  path: string[];
  parentLabel?: string;
  qualifier?: string;
  meta?: Record<string, string> | null;
}

// ---------------------------------------------------------------------------
// Module-level state — updated by QueryTabs, read by Monaco providers via
// getCompletionEntities(). A getter is used rather than a live binding so the
// provider always reads the current value at invocation time, regardless of
// bundler or HMR behaviour.
// ---------------------------------------------------------------------------

let completionEntities: CompletionEntity[] = [];

export function getCompletionEntities(): CompletionEntity[] {
  return completionEntities;
}

export function setCompletionEntities(entities: CompletionEntity[]): void {
  completionEntities = entities;
}

// Active connection context — stored so the Monaco provider can trigger a
// background fetch when entities are empty (e.g. if the initial useEffect
// fetch failed or hasn't completed yet when the user first opens autocomplete).
interface ConnectionContext {
  connection: ConnectionConfig;
  loadSchema: LoadSchemaFn;
}

let connectionContext: ConnectionContext | null = null;

// Shared in-flight promise so concurrent provider calls all await the same
// fetch rather than spawning parallel IPC round-trips.
let entitiesPromise: Promise<void> | null = null;

export function setConnectionContext(
  connection: ConnectionConfig,
  loadSchema: LoadSchemaFn,
): void {
  connectionContext = { connection, loadSchema };
  // Invalidate in-flight promise and cached entities — the connection changed.
  entitiesPromise = null;
  completionEntities = [];
}

export function clearConnectionContext(): void {
  connectionContext = null;
  entitiesPromise = null;
  completionEntities = [];
}

/**
 * Awaited by async Monaco providers to ensure entities are present before the
 * suggestion list is returned. All concurrent calls share the same in-flight
 * promise, so only one IPC traversal runs at a time.
 */
export async function ensureEntitiesLoaded(): Promise<void> {
  if (completionEntities.length > 0) return;
  if (!connectionContext) return;

  if (!entitiesPromise) {
    const ctx = connectionContext;
    entitiesPromise = fetchCompletionEntities(ctx.connection, ctx.loadSchema)
      .then((entities) => {
        if (entities.length > 0) setCompletionEntities(entities);
      })
      .catch(() => {
        // Fetch failed; entitiesPromise is nulled in finally so next call retries.
      })
      .finally(() => {
        entitiesPromise = null;
      });
  }

  return entitiesPromise;
}

// ---------------------------------------------------------------------------
// Keyword lists
// ---------------------------------------------------------------------------

export const SQL_KEYWORDS: string[] = [
  // Core DML
  "SELECT", "FROM", "WHERE", "AND", "OR", "NOT", "IN", "EXISTS", "BETWEEN",
  "LIKE", "ILIKE", "IS", "NULL", "ORDER", "BY", "ASC", "DESC", "LIMIT",
  "OFFSET", "FETCH", "FIRST", "NEXT", "ONLY", "TOP", "GROUP", "HAVING",
  "DISTINCT", "UNION", "UNION ALL", "INTERSECT", "EXCEPT", "ALL", "ANY",
  "SOME", "AS", "WITH", "RECURSIVE",
  // Window functions
  "OVER", "PARTITION", "ROWS", "RANGE", "UNBOUNDED", "PRECEDING", "FOLLOWING",
  "CURRENT", "ROW", "FILTER", "WITHIN", "GROUPS",
  // Joins
  "JOIN", "LEFT", "RIGHT", "INNER", "OUTER", "FULL", "CROSS", "NATURAL",
  "LATERAL", "ON", "USING",
  // DML mutations
  "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "MERGE", "UPSERT",
  "RETURNING", "CONFLICT", "DO", "NOTHING", "EXCLUDED",
  // DDL
  "CREATE", "TABLE", "VIEW", "INDEX", "SCHEMA", "DATABASE", "SEQUENCE",
  "TYPE", "FUNCTION", "PROCEDURE", "TRIGGER", "EXTENSION", "DROP", "ALTER",
  "TRUNCATE", "ADD", "COLUMN", "CONSTRAINT", "PRIMARY", "KEY", "FOREIGN",
  "REFERENCES", "UNIQUE", "CHECK", "DEFAULT", "CASCADE", "RESTRICT",
  "RENAME", "TO", "IF", "TEMP", "TEMPORARY",
  // TCL
  "BEGIN", "COMMIT", "ROLLBACK", "TRANSACTION", "SAVEPOINT", "RELEASE",
  // Control flow
  "CASE", "WHEN", "THEN", "ELSE", "END", "RETURN", "RETURNS", "LANGUAGE",
  "DECLARE", "RAISE", "NOTICE", "EXCEPTION",
  // Aggregate / window
  "COUNT", "SUM", "AVG", "MIN", "MAX", "COALESCE", "NULLIF", "CAST",
  "CONVERT", "ROW_NUMBER", "RANK", "DENSE_RANK", "LAG", "LEAD",
  "FIRST_VALUE", "LAST_VALUE", "NTILE", "PERCENT_RANK", "CUME_DIST",
  "STRING_AGG", "ARRAY_AGG", "JSON_AGG", "JSONB_AGG",
  // Scalar
  "NOW", "CURRENT_DATE", "CURRENT_TIME", "CURRENT_TIMESTAMP", "EXTRACT",
  "DATE_PART", "TRIM", "UPPER", "LOWER", "LENGTH", "SUBSTRING", "REPLACE",
  "CONCAT",
  // Data types
  "VARCHAR", "CHAR", "TEXT", "INTEGER", "INT", "BIGINT", "SMALLINT",
  "BOOLEAN", "FLOAT", "REAL", "DOUBLE", "DECIMAL", "NUMERIC", "DATE",
  "TIME", "TIMESTAMP", "TIMESTAMPTZ", "INTERVAL", "UUID", "JSON", "JSONB",
  "BYTEA", "SERIAL", "BIGSERIAL",
  // Literals
  "TRUE", "FALSE",
];

export const CYPHER_KEYWORDS: string[] = [
  // From existing tokenizer
  "MATCH", "OPTIONAL", "WHERE", "RETURN", "WITH", "ORDER", "BY", "LIMIT",
  "SKIP", "CREATE", "MERGE", "DELETE", "DETACH", "SET", "REMOVE", "UNWIND",
  "CALL", "YIELD", "AS", "AND", "OR", "NOT", "IN", "DISTINCT", "UNION",
  // Extended
  "EXISTS", "CASE", "WHEN", "THEN", "ELSE", "END", "NULL", "TRUE", "FALSE",
  "COUNT", "COLLECT", "LABELS", "TYPE", "ID", "KEYS", "NODES", "RELATIONSHIPS",
  "SIZE", "LENGTH", "HEAD", "TAIL", "RANGE", "REDUCE", "ALL", "ANY", "NONE",
  "SINGLE", "STARTS", "ENDS", "CONTAINS", "IS", "XOR", "FOREACH", "ON",
  "CONSTRAINT", "INDEX", "UNIQUE",
];

// ---------------------------------------------------------------------------
// Cache + fetch
// ---------------------------------------------------------------------------

const entityCache = new Map<string, CompletionEntity[]>();

type LoadSchemaFn = (
  connection: ConnectionConfig,
  node?: SchemaNode,
) => Promise<SchemaNode[]>;

/**
 * Returns completion entities for the given connection, using an in-memory
 * cache keyed by connection ID to avoid repeated IPC round-trips.
 */
export function clearCompletionCache(connectionId: string): void {
  entityCache.delete(connectionId);
}

export async function fetchCompletionEntities(
  connection: ConnectionConfig,
  loadSchema: LoadSchemaFn,
): Promise<CompletionEntity[]> {
  const cached = entityCache.get(connection.id);
  if (cached !== undefined) return cached;

  // Let errors propagate — callers decide whether to log or retry.
  // Only cache non-empty results: if the fetch fails or returns nothing,
  // leave the cache slot empty so the next attempt retries the full fetch.
  const entities = await buildEntities(connection, loadSchema);
  if (entities.length > 0) {
    entityCache.set(connection.id, entities);
  }
  return entities;
}

// ---------------------------------------------------------------------------
// Schema traversal
// ---------------------------------------------------------------------------

const KIND_DETAIL: Partial<Record<SchemaNodeKind, string>> = {
  database: "Database",
  schema: "Schema",
  table: "Table",
  view: "View",
  function: "Function",
  procedure: "Procedure",
  collection: "Collection",
  column: "Column",
  field: "Field",
  label: "Label",
  property: "Property",
  relationshipType: "Relationship type",
};

function toCompletionEntity(node: SchemaNode): CompletionEntity {
  return {
    label: node.label,
    kind: node.kind,
    detail: completionDetail(node),
    path: node.path,
    parentLabel:
      node.path.length >= 2 ? node.path[node.path.length - 2] : undefined,
    qualifier: completionQualifier(node),
    meta: node.meta,
  };
}

function completionQualifier(node: SchemaNode): string | undefined {
  if (node.path.length < 2) {
    return undefined;
  }

  if (node.kind === "column") {
    const ownerPath = node.path.slice(0, -1);
    return ownerPath.length >= 2
      ? ownerPath.slice(-2).join(".")
      : ownerPath[0];
  }

  if (node.kind === "field" || node.kind === "property") {
    return node.path[node.path.length - 2];
  }

  return undefined;
}

function completionDetail(node: SchemaNode): string {
  const base = KIND_DETAIL[node.kind] ?? node.kind;
  if (node.meta?.dataType && node.meta?.nullable) {
    return `${base} (${node.meta.dataType}, ${node.meta.nullable === "true" ? "nullable" : "not null"})`;
  }
  if (node.meta?.dataType) {
    return `${base} (${node.meta.dataType})`;
  }
  return base;
}

/**
 * For connections with a specific target database (PostgreSQL, MySQL, Azure SQL),
 * filter root-level nodes to only that database to avoid fetching schemas
 * and tables from every database on the server.
 */
function getTargetDatabase(connection: ConnectionConfig): string | undefined {
  if (
    connection.kind === "postgresql" ||
    connection.kind === "mysql" ||
    connection.kind === "azuresql"
  ) {
    return connection.database;
  }
  return undefined;
}

async function buildEntities(
  connection: ConnectionConfig,
  loadSchema: LoadSchemaFn,
): Promise<CompletionEntity[]> {
  const entities: CompletionEntity[] = [];
  const targetDatabase = getTargetDatabase(connection);

  // Root-level failure throws — fetchCompletionEntities will not cache the
  // result, allowing retries on the next invocation.
  const rootNodes = await loadSchema(connection);

  const filteredRoots = targetDatabase
    ? rootNodes.filter((n) => n.label === targetDatabase)
    : rootNodes;

  for (const root of filteredRoots) {
    await collectCompletionEntities(connection, loadSchema, root, entities, 0);
  }

  return entities;
}

const MAX_SCHEMA_CHILD_DEPTH = 3;

const COMPLETION_NODE_KINDS = new Set<SchemaNodeKind>([
  "table",
  "view",
  "function",
  "procedure",
  "collection",
  "column",
  "field",
  "label",
  "property",
  "relationshipType",
]);

async function collectCompletionEntities(
  connection: ConnectionConfig,
  loadSchema: LoadSchemaFn,
  node: SchemaNode,
  entities: CompletionEntity[],
  depth: number,
): Promise<void> {
  if (COMPLETION_NODE_KINDS.has(node.kind)) {
    entities.push(toCompletionEntity(node));
  }

  if (node.leaf || depth >= MAX_SCHEMA_CHILD_DEPTH) {
    return;
  }

  let children: SchemaNode[];
  try {
    children = await loadSchema(connection, node);
  } catch {
    return;
  }

  for (const child of children) {
    await collectCompletionEntities(
      connection,
      loadSchema,
      child,
      entities,
      depth + 1,
    );
  }
}
