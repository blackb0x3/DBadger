import { describe, expect, it } from "vitest";

import {
  appendQueryHistoryEntry,
  createQueryHistoryEntry,
  DEFAULT_QUERY_HISTORY_SETTINGS,
  normalizeQueryHistorySettings,
  redactQueryPreview,
} from "../lib/queryHistory";
import type {
  ConnectionConfig,
  QueryExecutionResult,
  QueryHistoryEntry,
  QueryTab,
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

const tab: QueryTab = {
  id: "tab-1",
  title: "Scratch 1",
  connectionId: "connection-1",
  query: "select 1;",
  source: { kind: "scratchpad" },
};

const result: QueryExecutionResult = {
  resultSets: [
    {
      id: "result-1",
      label: "Result 1",
      result: {
        kind: "table",
        columns: [],
        rows: [],
        rowCount: 2,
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
  logs: [],
  executionTimeMs: 12,
};

function makeEntry(overrides: Partial<QueryHistoryEntry> = {}): QueryHistoryEntry {
  return {
    id: "entry-1",
    connectionId: "connection-1",
    connectionName: "Warehouse",
    connectionKind: "postgresql",
    executedAt: "2026-06-30T12:00:00.000Z",
    durationMs: 12,
    resultSetCount: 1,
    rowCounts: [2],
    status: "success",
    source: {
      kind: "scratchpad",
      tabId: "tab-1",
      tabTitle: "Scratch 1",
    },
    ...overrides,
  };
}

describe("query history", () => {
  it("creates safe success metadata without storing a preview by default", () => {
    const entry = createQueryHistoryEntry({
      id: "entry-1",
      connection,
      tab,
      query: "select * from users where password = 'secret';",
      status: "success",
      durationMs: result.executionTimeMs,
      result,
      includeRedactedPreview: false,
      executedAt: "2026-06-30T12:00:00.000Z",
    });

    expect(entry).toMatchObject({
      id: "entry-1",
      connectionId: "connection-1",
      connectionName: "Warehouse",
      connectionKind: "postgresql",
      durationMs: 12,
      resultSetCount: 2,
      rowCounts: [2, null],
      status: "success",
      source: {
        kind: "scratchpad",
        tabId: "tab-1",
      },
    });
    expect(entry).not.toHaveProperty("preview");
    expect(JSON.stringify(entry)).not.toContain("secret");
  });

  it("redacts previews before storing query-shaped text", () => {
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
});
