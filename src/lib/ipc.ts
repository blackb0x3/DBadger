import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import type {
  ConnectionConfig,
  ConnectionTestResult,
  QueryExecutionResult,
  SchemaNode,
} from "../types";

// ---------------------------------------------------------------------------
// Zod schemas — validate IPC response shape at the boundary
// ---------------------------------------------------------------------------

const SchemaNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.string(),
  leaf: z.boolean(),
  path: z.array(z.string()),
  description: z.string().optional(),
  meta: z.record(z.string(), z.string()).optional(),
});

const ConnectionTestResultSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

const SqlResultColumnSchema = z.object({
  key: z.string(),
  name: z.string(),
  dataType: z.string(),
  nullable: z.boolean().nullish(),
});

const TableResultSetSchema = z.object({
  kind: z.literal("table"),
  columns: z.array(SqlResultColumnSchema),
  rows: z.array(z.record(z.string(), z.unknown())),
  rowCount: z.number(),
  message: z.string().nullish(), // Option<String> in Rust → null when None
});

const DocumentResultSetSchema = z.object({
  kind: z.literal("documents"),
  documents: z.array(z.unknown()),
  rowCount: z.number(),
  summary: z.unknown().optional(),
  graph: z.unknown().optional(),
});

const MessageResultSetSchema = z.object({
  kind: z.literal("message"),
  message: z.string(),
  summary: z.unknown().optional(),
});

const QueryResultSetSchema = z.object({
  id: z.string(),
  label: z.string(),
  result: z.discriminatedUnion("kind", [
    TableResultSetSchema,
    DocumentResultSetSchema,
    MessageResultSetSchema,
  ]),
});

const QueryLogEntrySchema = z.object({
  id: z.string(),
  tone: z.string(),
  title: z.string(),
  message: z.string().nullish(), // Option<String> in Rust → null when None
  statementIndex: z.number().optional(),
});

const QueryExecutionResultSchema = z.object({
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
  const raw = await invoke("test_connection", { connection });
  return ConnectionTestResultSchema.parse(raw) as ConnectionTestResult;
}

export async function invokeFetchSchema(
  connection: ConnectionConfig,
  node?: SchemaNode,
): Promise<SchemaNode[]> {
  const raw = await invoke("fetch_schema", { connection, node });
  return z.array(SchemaNodeSchema).parse(raw) as SchemaNode[];
}

export async function invokeExecuteQuery(
  connection: ConnectionConfig,
  query: string,
  rowLimit?: number,
  tabId?: string,
): Promise<QueryExecutionResult> {
  const raw = await invoke("execute_query", {
    connection,
    query,
    rowLimit,
    tabId,
  });
  return QueryExecutionResultSchema.parse(raw) as QueryExecutionResult;
}

export async function invokeCancelQuery(tabId: string): Promise<void> {
  await invoke("cancel_query", { tabId });
}
