import { describe, expect, it } from "vitest";

import {
  appendQueryHistoryEntry,
  createQueryHistoryEntry,
  DEFAULT_QUERY_HISTORY_SETTINGS,
  normalizeQueryHistorySettings,
  QUERY_HISTORY_RESULT_ROW_LIMIT,
  redactQueryPreview,
} from "../lib/queryHistory";
import type {
  ConnectionConfig,
  QueryExecutionResult,
  QueryHistoryEntry,
} from "../types";

const connection: ConnectionConfig = {
  id: "connection-1",
  name: "Warehouse",
  kind: "postgresql",
  host: "localhost",
  port: 5432,
  database: "dbadger",
  username: "dbadger",
  password: "secret",
  ssl: false,
};

const rows = Array.from({ length: 125 }, (_, index) => ({ id: index + 1 }));
const documents = Array.from({ length: 130 }, (_, index) => ({ id: index + 1 }));

const result: QueryExecutionResult = {
  resultSets: [
    {
      id: "result-1",
      label: "Result 1",
      result: {
        kind: "table",
        columns: [{ key: "id", name: "id", dataType: "integer" }],
        rows,
        rowCount: rows.length,
      },
    },
    {
      id: "documents-1",
      label: "Documents",
      result: {
        kind: "documents",
        documents,
        rowCount: documents.length,
        summary: { rows: documents.length },
      },
    },
    {
      id: "message-1",
      label: "Message",
      result: {
        kind: "message",
        message: "ok",
      },
    },
  ],
  logs: [
    {
      id: "log-1",
      tone: "success",
      title: "Executed",
    },
  ],
  executionTimeMs: 12,
};

function makeEntry(overrides: Partial<QueryHistoryEntry> = {}): QueryHistoryEntry {
  return {
    id: "entry-1",
    connectionId: "connection-1",
    connectionName: "Warehouse",
    connectionKind: "postgresql",
    query: "select 1;",
    executedAt: "2026-06-30T12:00:00.000Z",
    durationMs: 12,
    resultSetCount: 1,
    rowCounts: [2],
    status: "success",
    result: {
      resultSets: [
        {
          id: "result-1",
          label: "Result 1",
          result: {
            kind: "table",
            columns: [{ key: "id", name: "id", dataType: "integer" }],
            rows: [{ id: 1 }],
            rowCount: 2,
          },
        },
      ],
      logs: [],
      executionTimeMs: 12,
    },
    ...overrides,
  };
}

describe("query history", () => {
  it("creates persistent snapshots with executed query text and sampled results", () => {
    const entry = createQueryHistoryEntry({
      id: "entry-1",
      connection,
      query: "select * from users where password = 'secret';",
      status: "success",
      durationMs: result.executionTimeMs,
      result,
      executedAt: "2026-06-30T12:00:00.000Z",
    });

    expect(entry).toMatchObject({
      id: "entry-1",
      connectionId: "connection-1",
      connectionName: "Warehouse",
      connectionKind: "postgresql",
      query: "select * from users where password = 'secret';",
      durationMs: 12,
      resultSetCount: 3,
      rowCounts: [125, 130, null],
      status: "success",
    });
    const tableResult = entry.result?.resultSets[0]?.result;
    const documentResult = entry.result?.resultSets[1]?.result;
    expect(tableResult?.kind).toBe("table");
    expect(tableResult?.kind === "table" ? tableResult.rows : []).toHaveLength(
      QUERY_HISTORY_RESULT_ROW_LIMIT,
    );
    expect(tableResult?.kind === "table" ? tableResult.rowCount : null).toBe(125);
    expect(documentResult?.kind).toBe("documents");
    expect(
      documentResult?.kind === "documents" ? documentResult.documents : [],
    ).toHaveLength(QUERY_HISTORY_RESULT_ROW_LIMIT);
    expect(documentResult?.kind === "documents" ? documentResult.rowCount : null).toBe(130);
    expect(entry.result?.logs).toEqual(result.logs);
  });

  it("redacts failure errors before storing query-shaped text", () => {
    const entry = createQueryHistoryEntry({
      id: "entry-1",
      connection,
      query: "INVALID SQL",
      status: "failure",
      durationMs: 5,
      errorMessage: "password = 'secret' and token = abc123",
      executedAt: "2026-06-30T12:00:00.000Z",
    });

    expect(entry.query).toBe("INVALID SQL");
    expect(entry.result).toBeUndefined();
    expect(entry.errorMessage).toBe("password = [redacted] and token = [redacted]");
  });

  it("redacts query-shaped text", () => {
    expect(
      redactQueryPreview(`
        -- token is hidden
        select * from users
        where password = 'secret'
          and api_key = "abc123"
          and url = 'postgres://user:pass@example/db'
          and id = 42;
      `),
    ).toBe(
      "-- [comment] select * from users where password = [redacted] and api_key = [redacted] and url = [literal] and id = [number];",
    );
  });

  it("prunes persisted entries by count and age", () => {
    const recentEntries = Array.from({ length: 11 }, (_, index) =>
      makeEntry({
        id: `recent-${index}`,
        executedAt: `2026-06-${String(30 - index).padStart(2, "0")}T12:00:00.000Z`,
      }),
    );
    const settings = normalizeQueryHistorySettings(
      {
        ...DEFAULT_QUERY_HISTORY_SETTINGS,
        maxEntries: 10,
        maxAgeDays: 20,
        entries: [
          makeEntry({
            id: "old",
            executedAt: "2026-06-01T12:00:00.000Z",
          }),
          ...recentEntries,
        ],
      },
      new Date("2026-07-01T12:00:00.000Z"),
    );

    expect(settings.entries).toHaveLength(10);
    expect(settings.entries.map((entry) => entry.id)).toEqual(
      Array.from({ length: 10 }, (_, index) => `recent-${index}`),
    );
    expect(settings.entries.some((entry) => entry.id === "old")).toBe(false);
  });

  it("clears normalized entries when history is disabled", () => {
    const settings = normalizeQueryHistorySettings({
      ...DEFAULT_QUERY_HISTORY_SETTINGS,
      enabled: false,
      entries: [makeEntry()],
    });

    expect(settings.entries).toEqual([]);
  });

  it("appends newest entries and removes duplicate ids", () => {
    const settings = appendQueryHistoryEntry(
      {
        ...DEFAULT_QUERY_HISTORY_SETTINGS,
        entries: [makeEntry({ id: "entry-1", durationMs: 10 })],
      },
      makeEntry({ id: "entry-1", durationMs: 20 }),
      new Date("2026-07-01T12:00:00.000Z"),
    );

    expect(settings.entries).toHaveLength(1);
    expect(settings.entries[0]).toMatchObject({
      id: "entry-1",
      durationMs: 20,
    });
  });

  it("drops legacy metadata-only entries during normalization", () => {
    const settings = normalizeQueryHistorySettings({
      ...DEFAULT_QUERY_HISTORY_SETTINGS,
      entries: [
        {
          id: "legacy",
          connectionId: "connection-1",
          connectionName: "Warehouse",
          connectionKind: "postgresql",
          executedAt: "2026-06-30T12:00:00.000Z",
          durationMs: 12,
          resultSetCount: 1,
          rowCounts: [1],
          status: "success",
          source: {
            kind: "scratchpad",
            tabId: "tab-1",
            tabTitle: "Scratch 1",
          },
        },
      ],
    });

    expect(settings.entries).toEqual([]);
  });
});
