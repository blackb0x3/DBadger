import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { invokeExecuteQuery, invokeFetchSchema } from "../lib/ipc";
import type {
  ConnectionConfig,
  QueryParameters,
  QueryExecutionResult,
  SchemaNode,
} from "../types";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

const connection: ConnectionConfig = {
  id: "sqlite-1",
  name: "SQLite",
  kind: "sqlite",
  filePath: ":memory:",
};

function execution(
  result: QueryExecutionResult["resultSets"][number],
): QueryExecutionResult {
  return {
    resultSets: [result],
    logs: [
      {
        id: "log-1",
        tone: "info",
        title: "Query completed",
        message: null,
        statementIndex: null,
      },
    ],
    executionTimeMs: 12,
  };
}

describe("invokeExecuteQuery IPC validation", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it("accepts table result payloads", async () => {
    const payload = execution({
      id: "result-1",
      label: "Result 1",
      result: {
        kind: "table",
        columns: [
          { key: "id", name: "id", dataType: "integer", nullable: false },
        ],
        rows: [{ id: 1 }],
        rowCount: 1,
        message: null,
      },
    });
    mockInvoke.mockResolvedValue(payload);

    await expect(invokeExecuteQuery(connection, "select 1")).resolves.toEqual(
      payload,
    );
  });

  it("passes validated query parameters to execute_query", async () => {
    const payload = execution({
      id: "result-1",
      label: "Result 1",
      result: {
        kind: "table",
        columns: [
          { key: "id", name: "id", dataType: "integer", nullable: false },
        ],
        rows: [{ id: 7 }],
        rowCount: 1,
        message: null,
      },
    });
    const parameters: QueryParameters = {
      positional: [
        { type: "integer", value: 7 },
        { type: "string", value: "Ada" },
        { type: "null" },
      ],
    };
    mockInvoke.mockResolvedValue(payload);

    await expect(
      invokeExecuteQuery(connection, "select ? as id", 100, "tab-1", parameters),
    ).resolves.toEqual(payload);

    expect(mockInvoke).toHaveBeenCalledWith("execute_query", {
      connection,
      query: "select ? as id",
      rowLimit: 100,
      tabId: "tab-1",
      parameters,
    });
  });

  it("rejects malformed query parameter payloads before invoke", async () => {
    await expect(
      invokeExecuteQuery(connection, "select ?", undefined, "tab-1", {
        positional: [{ type: "float", value: Number.NaN }],
      } as never),
    ).rejects.toThrow();

    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it("rejects unsafe named query parameter names before invoke", async () => {
    await expect(
      invokeExecuteQuery(connection, "match (n) return n", undefined, "tab-1", {
        named: {
          "bad-name": { type: "string", value: "Ada" },
        },
      }),
    ).rejects.toThrow();

    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it("rejects mixed positional and named query parameters before invoke", async () => {
    await expect(
      invokeExecuteQuery(connection, "select ?", undefined, "tab-1", {
        positional: [{ type: "integer", value: 1 }],
        named: { id: { type: "integer", value: 1 } },
      }),
    ).rejects.toThrow();

    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it("rejects malformed table result payloads", async () => {
    mockInvoke.mockResolvedValue(
      execution({
        id: "result-1",
        label: "Result 1",
        result: {
          kind: "table",
          columns: [],
          rows: [],
          rowCount: "one",
          message: null,
        },
      } as never),
    );

    await expect(invokeExecuteQuery(connection, "select 1")).rejects.toThrow();
  });

  it("accepts document result payloads with graph data", async () => {
    const payload = execution({
      id: "result-1",
      label: "Result 1",
      result: {
        kind: "documents",
        documents: [{ name: "Ada" }],
        rowCount: 1,
        summary: { rows: 1, details: { source: "neo4j" } },
        graph: {
          nodes: [
            {
              id: "node-1",
              labels: ["Person"],
              properties: { name: "Ada" },
            },
          ],
          edges: [
            {
              id: "edge-1",
              type: "KNOWS",
              startNodeId: "node-1",
              endNodeId: "node-2",
              properties: { since: 2024 },
            },
          ],
        },
      },
    });
    mockInvoke.mockResolvedValue(payload);

    await expect(
      invokeExecuteQuery(connection, "match (n) return n"),
    ).resolves.toEqual(payload);
  });

  it("rejects malformed document graph payloads", async () => {
    mockInvoke.mockResolvedValue(
      execution({
        id: "result-1",
        label: "Result 1",
        result: {
          kind: "documents",
          documents: [],
          rowCount: 0,
          graph: {
            nodes: [{ id: 1, labels: [], properties: {} }],
            edges: [],
          },
        },
      } as never),
    );

    await expect(
      invokeExecuteQuery(connection, "match (n) return n"),
    ).rejects.toThrow();
  });

  it("accepts message result payloads", async () => {
    const payload = execution({
      id: "result-1",
      label: "Result 1",
      result: {
        kind: "message",
        message: "Statement completed.",
        summary: { rows: null, details: "ok" },
      },
    });
    mockInvoke.mockResolvedValue(payload);

    await expect(invokeExecuteQuery(connection, "vacuum")).resolves.toEqual(
      payload,
    );
  });

  it("rejects malformed message result payloads", async () => {
    mockInvoke.mockResolvedValue(
      execution({
        id: "result-1",
        label: "Result 1",
        result: {
          kind: "message",
          message: "Statement completed.",
          summary: { rows: "none" },
        },
      } as never),
    );

    await expect(invokeExecuteQuery(connection, "vacuum")).rejects.toThrow();
  });
});

describe("invokeFetchSchema IPC validation", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it("accepts schema nodes with column, field, and property kinds", async () => {
    const payload: SchemaNode[] = [
      {
        id: "app:public:users:id",
        label: "id",
        kind: "column",
        leaf: true,
        path: ["app", "public", "users", "id"],
        description: null,
        meta: { dataType: "integer", nullable: "false" },
      },
      {
        id: "app:orders:customer.email",
        label: "customer.email",
        kind: "field",
        leaf: true,
        path: ["app", "orders", "customer.email"],
      },
      {
        id: "Person:name",
        label: "name",
        kind: "property",
        leaf: true,
        path: ["Person", "name"],
      },
    ];
    mockInvoke.mockResolvedValue(payload);

    await expect(invokeFetchSchema(connection)).resolves.toEqual(payload);
  });

  it("rejects malformed schema nodes", async () => {
    mockInvoke.mockResolvedValue([
      {
        id: "bad",
        label: "bad",
        kind: "column",
        leaf: "yes",
        path: ["bad"],
      },
    ]);

    await expect(invokeFetchSchema(connection)).rejects.toThrow();
  });
});
