import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { logger, redactConnectionMetadata, type LogPayload } from "./logger";
import type {
  ConnectionConfig,
  ConnectionTestResult,
  GraphResultData,
  GraphResultEdge,
  GraphResultNode,
  JsonValue,
  QueryParameters,
  QueryExecutionResult,
  QueryLogEntry,
  QueryResultSet,
  ResultSummary,
  SchemaNode,
  SqlResultColumn,
} from "../types";

// ---------------------------------------------------------------------------
// Zod schemas — validate IPC response shape at the boundary
// ---------------------------------------------------------------------------

const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number(),
    z.string(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

const ParameterJsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number().finite(),
    z.string(),
    z.array(ParameterJsonValueSchema),
    z.record(z.string(), ParameterJsonValueSchema),
  ]),
);

export const QueryParameterValueSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("null") }).strict(),
  z.object({ type: z.literal("boolean"), value: z.boolean() }).strict(),
  z.object({ type: z.literal("integer"), value: z.number().int().safe() }).strict(),
  z.object({ type: z.literal("float"), value: z.number().finite() }).strict(),
  z.object({ type: z.literal("string"), value: z.string() }).strict(),
  z.object({ type: z.literal("json"), value: ParameterJsonValueSchema }).strict(),
]);

const ParameterNameSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);

export const QueryParametersSchema: z.ZodType<QueryParameters> = z
  .object({
    positional: z.array(QueryParameterValueSchema).optional(),
    named: z.record(ParameterNameSchema, QueryParameterValueSchema).optional(),
  })
  .strict()
  .refine(
    (value) =>
      !(
        value.positional !== undefined &&
        value.positional.length > 0 &&
        value.named !== undefined &&
        Object.keys(value.named).length > 0
      ),
    "Query parameters must be either positional or named, not both.",
  );

export const SchemaNodeSchema: z.ZodType<SchemaNode> = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum([
    "database",
    "schema",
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
  ]),
  leaf: z.boolean(),
  path: z.array(z.string()),
  description: z.string().nullish(),
  meta: z.record(z.string(), z.string()).nullish(),
});

const ConnectionTestResultSchema: z.ZodType<ConnectionTestResult> = z.object({
  success: z.boolean(),
  message: z.string(),
});

const SqlResultColumnSchema: z.ZodType<SqlResultColumn> = z.object({
  key: z.string(),
  name: z.string(),
  dataType: z.string(),
  nullable: z.boolean().nullish(),
});

export const ResultSummarySchema: z.ZodType<ResultSummary> = z.object({
  rows: z.number().nullish(),
  details: JsonValueSchema.nullish(),
});

export const GraphResultNodeSchema: z.ZodType<GraphResultNode> = z.object({
  id: z.string(),
  labels: z.array(z.string()),
  properties: z.record(z.string(), JsonValueSchema),
});

export const GraphResultEdgeSchema: z.ZodType<GraphResultEdge> = z.object({
  id: z.string(),
  type: z.string(),
  startNodeId: z.string(),
  endNodeId: z.string(),
  properties: z.record(z.string(), JsonValueSchema),
});

export const GraphResultDataSchema: z.ZodType<GraphResultData> = z.object({
  nodes: z.array(GraphResultNodeSchema),
  edges: z.array(GraphResultEdgeSchema),
});

const TableResultSetSchema = z.object({
  kind: z.literal("table"),
  columns: z.array(SqlResultColumnSchema),
  rows: z.array(z.record(z.string(), JsonValueSchema)),
  rowCount: z.number(),
  message: z.string().nullish(), // Option<String> in Rust → null when None
});

const DocumentResultSetSchema = z.object({
  kind: z.literal("documents"),
  documents: z.array(JsonValueSchema),
  rowCount: z.number(),
  summary: ResultSummarySchema.nullish(),
  graph: GraphResultDataSchema.nullish(),
});

const MessageResultSetSchema = z.object({
  kind: z.literal("message"),
  message: z.string(),
  summary: ResultSummarySchema.nullish(),
});

const QueryResultSetSchema: z.ZodType<QueryResultSet> = z.object({
  id: z.string(),
  label: z.string(),
  result: z.discriminatedUnion("kind", [
    TableResultSetSchema,
    DocumentResultSetSchema,
    MessageResultSetSchema,
  ]),
});

const QueryLogEntrySchema: z.ZodType<QueryLogEntry> = z.object({
  id: z.string(),
  tone: z.enum(["info", "success", "error"]),
  title: z.string(),
  message: z.string().nullish(), // Option<String> in Rust → null when None
  statementIndex: z.number().nullish(),
});

export const QueryExecutionResultSchema: z.ZodType<QueryExecutionResult> = z.object({
  resultSets: z.array(QueryResultSetSchema),
  logs: z.array(QueryLogEntrySchema),
  executionTimeMs: z.number(),
});

// ---------------------------------------------------------------------------
// IPC wrappers
// ---------------------------------------------------------------------------

export async function invokeTestConnection(
  connection: ConnectionConfig,
): Promise<ConnectionTestResult> {
  return withInvokeLogging(
    "test_connection",
    redactConnectionMetadata(connection),
    async () => {
      const raw = await invoke("test_connection", { connection });
      return ConnectionTestResultSchema.parse(raw);
    },
    (result) => ({ success: result.success }),
  );
}

export async function invokeFetchSchema(
  connection: ConnectionConfig,
  node?: SchemaNode,
): Promise<SchemaNode[]> {
  return withInvokeLogging(
    "fetch_schema",
    {
      ...redactConnectionMetadata(connection),
      nodeId: node?.id,
      nodeKind: node?.kind,
    },
    async () => {
      const raw = await invoke("fetch_schema", { connection, node });
      return z.array(SchemaNodeSchema).parse(raw);
    },
    (result) => ({ nodeCount: result.length }),
  );
}

export async function invokeExecuteQuery(
  connection: ConnectionConfig,
  query: string,
  rowLimit?: number,
  tabId?: string,
  parameters?: QueryParameters,
): Promise<QueryExecutionResult> {
  const validatedParameters =
    parameters === undefined ? undefined : QueryParametersSchema.parse(parameters);
  return withInvokeLogging(
    "execute_query",
    {
      ...redactConnectionMetadata(connection),
      tabId,
      queryLength: query.length,
      rowLimit,
      parameterCount: countQueryParameters(validatedParameters),
      secretCount: countSecretQueryParameters(validatedParameters),
    },
    async () => {
      const raw = await invoke("execute_query", {
        connection,
        query,
        rowLimit,
        tabId,
        parameters: validatedParameters,
      });
      return QueryExecutionResultSchema.parse(raw);
    },
    (result) => ({
      resultSetCount: result.resultSets.length,
      logCount: result.logs.length,
      executionTimeMs: result.executionTimeMs,
    }),
  );
}

export async function invokeCancelQuery(tabId: string): Promise<void> {
  await withInvokeLogging(
    "cancel_query",
    { tabId },
    async () => {
      await invoke("cancel_query", { tabId });
    },
  );
}

export async function invokeSetSecretVariable(
  ref: string,
  serializedValue: string,
): Promise<void> {
  await withInvokeLogging(
    "set_secret_variable",
    { valueLength: serializedValue.length },
    async () => {
      await invoke("set_secret_variable", { ref, serializedValue });
    },
  );
}

export async function invokeGetSecretVariable(ref: string): Promise<string> {
  return withInvokeLogging(
    "get_secret_variable",
    {},
    async () => {
      return z.string().parse(await invoke("get_secret_variable", { ref }));
    },
    (result) => ({ valueLength: result.length }),
  );
}

export async function invokeDeleteSecretVariable(ref: string): Promise<void> {
  await withInvokeLogging(
    "delete_secret_variable",
    {},
    async () => {
      await invoke("delete_secret_variable", { ref });
    },
  );
}

export async function invokeAllowProjectMetadataFiles(
  projectRootPath: string,
): Promise<void> {
  await withInvokeLogging(
    "allow_project_metadata_files",
    { projectPath: projectRootPath },
    async () => {
      await invoke("allow_project_metadata_files", { projectRootPath });
    },
  );
}

async function withInvokeLogging<T>(
  commandName: string,
  startPayload: LogPayload,
  run: () => Promise<T>,
  summarizeSuccess?: (result: T) => LogPayload,
): Promise<T> {
  const startedAt = Date.now();
  logger.debug("ipc.invoke.start", { commandName, ...startPayload });

  try {
    const result = await run();
    logger.debug("ipc.invoke.success", {
      commandName,
      elapsedMs: Date.now() - startedAt,
      ...summarizeSuccess?.(result),
    });
    return result;
  } catch (error) {
    logger.warn("ipc.invoke.failed", {
      commandName,
      elapsedMs: Date.now() - startedAt,
      ...summarizeInvokeError(error),
    });
    throw error;
  }
}

function summarizeInvokeError(error: unknown): LogPayload {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as Record<string, unknown>).code === "string"
  ) {
    return {
      errorName: "CommandError",
      errorCode: (error as Record<string, string>).code,
    };
  }

  return {
    errorName: error instanceof Error ? error.name : typeof error,
  };
}

function countQueryParameters(parameters: QueryParameters | undefined) {
  if (!parameters) {
    return 0;
  }

  return (
    (parameters.positional?.length ?? 0) +
    (parameters.named ? Object.keys(parameters.named).length : 0)
  );
}

function countSecretQueryParameters(_parameters: QueryParameters | undefined) {
  return 0;
}
