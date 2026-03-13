import { invoke } from "@tauri-apps/api/core";
import type {
  ConnectionConfig,
  ConnectionTestResult,
  QueryExecutionResult,
  SchemaNode,
} from "../types";

function assertObject(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new Error(`IPC response for ${label} is not an object.`);
  }
}

function assertArray(value: unknown, label: string): asserts value is unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`IPC response for ${label} is not an array.`);
  }
}

export async function invokeTestConnection(
  connection: ConnectionConfig,
): Promise<ConnectionTestResult> {
  const result = await invoke<ConnectionTestResult>("test_connection", {
    connection,
  });
  assertObject(result, "test_connection");
  if (typeof result.success !== "boolean" || typeof result.message !== "string") {
    throw new Error("IPC response for test_connection has unexpected shape.");
  }
  return result;
}

export async function invokeFetchSchema(
  connection: ConnectionConfig,
  node?: SchemaNode,
): Promise<SchemaNode[]> {
  const result = await invoke<SchemaNode[]>("fetch_schema", {
    connection,
    node,
  });
  assertArray(result, "fetch_schema");
  return result;
}

export async function invokeExecuteQuery(
  connection: ConnectionConfig,
  query: string,
  rowLimit?: number,
  tabId?: string,
): Promise<QueryExecutionResult> {
  const result = await invoke<QueryExecutionResult>("execute_query", {
    connection,
    query,
    rowLimit,
    tabId,
  });
  assertObject(result, "execute_query");
  if (!Array.isArray(result.resultSets) || typeof result.executionTimeMs !== "number") {
    throw new Error("IPC response for execute_query has unexpected shape.");
  }
  return result;
}

export async function invokeCancelQuery(tabId: string): Promise<void> {
  await invoke("cancel_query", { tabId });
}
