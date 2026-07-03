import { afterEach, describe, expect, it } from "vitest";

import {
  clearDiagnosticsLogEntries,
  configureDiagnosticsLogBuffer,
  getDiagnosticsLogEntries,
  parseBackendLogRecord,
  recordBackendLog,
  resetDiagnosticsLogsForTests,
} from "../lib/diagnosticsLogs";
import { logger, resetLoggerForTests, setDebugLoggingEnabled } from "../lib/logger";

describe("diagnostics log store", () => {
  afterEach(() => {
    resetDiagnosticsLogsForTests();
    resetLoggerForTests();
  });

  it("captures redacted frontend logs from the logger fanout", () => {
    logger.info("query.execute.start", {
      query: "select * from users",
      queryLength: 19,
    });

    expect(getDiagnosticsLogEntries()).toEqual([
      expect.objectContaining({
        source: "frontend",
        workflow: "query",
        event: "query.execute.start",
        payload: {
          query: "[redacted]",
          queryLength: 19,
        },
      }),
    ]);
  });

  it("keeps a bounded current-session buffer", () => {
    setDebugLoggingEnabled(true);
    configureDiagnosticsLogBuffer(2);

    logger.debug("app.one");
    logger.info("app.two");
    logger.warn("app.three");

    expect(getDiagnosticsLogEntries().map((entry) => entry.event)).toEqual([
      "app.three",
      "app.two",
    ]);
  });

  it("clears only entries matching the supplied predicate", () => {
    logger.info("connection.test.start");
    logger.info("query.execute.start");

    clearDiagnosticsLogEntries((entry) => entry.workflow === "connection");

    expect(getDiagnosticsLogEntries().map((entry) => entry.event)).toEqual([
      "query.execute.start",
    ]);
  });

  it("parses known safe backend command log messages", () => {
    expect(
      parseBackendLogRecord({
        level: "INFO",
        message:
          'execute_query success: SafeConnectionMetadata { id: "conn-1", name: "Orders", kind: "postgresql", endpoint: Some("localhost:5432"), database: Some("app"), auth_mode: None }; tab_id=tab-1; result_set_count=2; execution_time_ms=24',
      }),
    ).toEqual({
      level: "info",
      workflow: "query",
      event: "query.success",
      payload: {
        connectionId: "conn-1",
        connectionName: "Orders",
        databaseKind: "postgresql",
        endpoint: "localhost:5432",
        database: "app",
        authMode: null,
        tabId: "tab-1",
        resultSetCount: 2,
        executionTimeMs: 24,
      },
    });
  });

  it("parses Tauri-prefixed backend command log messages", () => {
    expect(
      parseBackendLogRecord({
        message:
          '[2026-07-02][19:01:06][dbadger_lib][INFO] execute_query start: SafeConnectionMetadata { id: "conn-1", name: "Orders", kind: "azuresql", endpoint: Some("server.database.windows.net:1433"), database: Some("app"), auth_mode: Some("entraDeveloper") }; tab_id=tab-1; query_length=122; row_limit=Some(1000); parameter_count=0',
      }),
    ).toEqual({
      level: "info",
      workflow: "query",
      event: "query.start",
      payload: {
        connectionId: "conn-1",
        connectionName: "Orders",
        databaseKind: "azuresql",
        endpoint: "server.database.windows.net:1433",
        database: "app",
        authMode: "entraDeveloper",
        tabId: "tab-1",
        queryLength: 122,
        rowLimit: 1000,
        parameterCount: 0,
      },
    });
  });

  it("trims the newest-first buffer from the end when reconfigured", () => {
    logger.info("app.one");
    logger.info("app.two");
    logger.info("app.three");

    configureDiagnosticsLogBuffer(2);

    expect(getDiagnosticsLogEntries().map((entry) => entry.event)).toEqual([
      "app.three",
      "app.two",
    ]);
  });

  it("falls back to a truncated backend message without inferred structure", () => {
    const parsed = parseBackendLogRecord({
      level: 4,
      message: `unexpected ${"x".repeat(600)}`,
    });

    expect(parsed.level).toBe("warn");
    expect(parsed.workflow).toBe("backend");
    expect(parsed.event).toBe("backend.log");
    expect(String(parsed.payload?.message)).toHaveLength(503);
  });

  it("records backend logs as backend diagnostics entries", () => {
    recordBackendLog({
      level: "ERROR",
      message: "cancel_query requested: tab_id=tab-1",
      timestamp: "2026-07-02T10:00:00.000Z",
    });

    expect(getDiagnosticsLogEntries()).toEqual([
      expect.objectContaining({
        level: "error",
        source: "backend",
        workflow: "query",
        event: "query.cancel.requested",
        payload: { tabId: "tab-1" },
        timestamp: "2026-07-02T10:00:00.000Z",
      }),
    ]);
  });

  it("does not record backend child schema traversal logs", () => {
    recordBackendLog({
      level: "INFO",
      message:
        'fetch_schema start: SafeConnectionMetadata { id: "conn-1", name: "Orders", kind: "azuresql", endpoint: Some("server.database.windows.net:1433"), database: Some("app"), auth_mode: Some("entraDeveloper") }; node_id=Some("app:dbo:orders"); node_kind=Some("Table")',
      timestamp: "2026-07-02T10:00:00.000Z",
    });
    recordBackendLog({
      level: "INFO",
      message:
        'fetch_schema success: SafeConnectionMetadata { id: "conn-1", name: "Orders", kind: "azuresql", endpoint: Some("server.database.windows.net:1433"), database: Some("app"), auth_mode: Some("entraDeveloper") }; node_id=Some("app:dbo:orders"); node_kind=Some("Table"); node_count=4',
      timestamp: "2026-07-02T10:00:01.000Z",
    });

    expect(getDiagnosticsLogEntries()).toEqual([]);
  });

  it("records backend root schema logs", () => {
    recordBackendLog({
      level: "INFO",
      message:
        'fetch_schema success: SafeConnectionMetadata { id: "conn-1", name: "Orders", kind: "azuresql", endpoint: Some("server.database.windows.net:1433"), database: Some("app"), auth_mode: Some("entraDeveloper") }; node_id=None; node_kind=None; node_count=1',
      timestamp: "2026-07-02T10:00:00.000Z",
    });

    expect(getDiagnosticsLogEntries()).toEqual([
      expect.objectContaining({
        source: "backend",
        workflow: "schema",
        event: "schema.success",
        payload: expect.objectContaining({
          nodeId: null,
          nodeKind: null,
          nodeCount: 1,
        }),
      }),
    ]);
  });
});
