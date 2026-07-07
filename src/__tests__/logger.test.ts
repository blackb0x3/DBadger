import { afterEach, describe, expect, it } from "vitest";

import {
  logger,
  redactConnectionMetadata,
  redactLogPayload,
  resetLoggerForTests,
  setDebugLoggingEnabled,
  setLoggerSink,
  subscribeToLogs,
  type LogEntry,
} from "../lib/logger";
import type { ConnectionConfig } from "../types";

describe("logger", () => {
  const entries: LogEntry[] = [];

  afterEach(() => {
    resetLoggerForTests();
    entries.length = 0;
  });

  it("suppresses debug entries by default", () => {
    setLoggerSink((entry) => entries.push(entry));

    logger.debug("debug.hidden", { value: 1 });
    logger.info("info.visible", { value: 2 });

    expect(entries.map((entry) => entry.event)).toEqual(["info.visible"]);
  });

  it("emits debug entries when debug logging is enabled", () => {
    setLoggerSink((entry) => entries.push(entry));
    setDebugLoggingEnabled(true);

    logger.debug("debug.visible", { value: 1 });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      level: "debug",
      event: "debug.visible",
      payload: { value: 1 },
    });
  });

  it("emits warning and error entries at the default level", () => {
    setLoggerSink((entry) => entries.push(entry));

    logger.warn("warning.visible");
    logger.error("error.visible", { error: new Error("boom") });

    expect(entries.map((entry) => entry.level)).toEqual(["warn", "error"]);
    expect(entries[1]?.payload).toEqual({
      error: {
        name: "Error",
        message: "boom",
      },
    });
  });

  it("fans out redacted entries to subscribers without replacing the configured sink", () => {
    const sinkEntries: LogEntry[] = [];
    const subscriberEntries: LogEntry[] = [];
    setLoggerSink((entry) => sinkEntries.push(entry));
    const unsubscribe = subscribeToLogs((entry) => subscriberEntries.push(entry));

    logger.info("connection.test.start", {
      connectionString: "mongodb://user:pw@example/app",
      query: "select * from users",
      queryLength: 19,
    });

    unsubscribe();
    logger.info("connection.test.success");

    expect(sinkEntries).toHaveLength(2);
    expect(subscriberEntries).toEqual([
      expect.objectContaining({
        event: "connection.test.start",
        payload: {
          connectionString: "[redacted]",
          query: "[redacted]",
          queryLength: 19,
        },
      }),
    ]);
  });

  it("redacts secrets, raw query text, database URLs, and file content", () => {
    expect(
      redactLogPayload({
        password: "pw",
        clientSecret: "secret",
        token: "token",
        privateKey: "key",
        connectionString: "mongodb://user:pw@example/db",
        uri: "neo4j://user:pw@example",
        query: "select * from users",
        fileContent: "contents",
        replacementText: "replace with this",
        variable: "stored value",
        parameter: "bound value",
        keychainRef: "dbadger.variable.app.secret",
        queryLength: 19,
      }),
    ).toEqual({
      password: "[redacted]",
      clientSecret: "[redacted]",
      token: "[redacted]",
      privateKey: "[redacted]",
      connectionString: "[redacted]",
      uri: "[redacted]",
      query: "[redacted]",
      fileContent: "[redacted]",
      replacementText: "[redacted]",
      variable: "[redacted]",
      parameter: "[redacted]",
      keychainRef: "[redacted]",
      queryLength: 19,
    });
  });

  it("returns safe connection metadata without credentials or full URLs", () => {
    const mongoConnection: ConnectionConfig = {
      id: "mongo-1",
      name: "Mongo",
      kind: "mongodb",
      connectionString: "mongodb://user:pw@example/db",
      database: "app",
    };
    const neo4jConnection: ConnectionConfig = {
      id: "neo4j-1",
      name: "Neo4j",
      kind: "neo4j",
      uri: "neo4j://user:pw@example",
      username: "neo",
      password: "pw",
      database: "neo4j",
    };
    const mysqlConnection: ConnectionConfig = {
      id: "mysql-1",
      name: "MySQL",
      kind: "mysql",
      host: "localhost",
      port: 3306,
      database: "app",
      username: "root",
      password: "pw",
      sslMode: "preferred",
    };

    expect(redactConnectionMetadata(mongoConnection)).toEqual({
      connectionId: "mongo-1",
      connectionName: "Mongo",
      databaseKind: "mongodb",
      database: "app",
      hasConnectionString: true,
    });
    expect(redactConnectionMetadata(neo4jConnection)).toEqual({
      connectionId: "neo4j-1",
      connectionName: "Neo4j",
      databaseKind: "neo4j",
      database: "neo4j",
      hasUri: true,
    });
    expect(redactConnectionMetadata(mysqlConnection)).toEqual({
      connectionId: "mysql-1",
      connectionName: "MySQL",
      databaseKind: "mysql",
      host: "localhost",
      port: 3306,
      database: "app",
      sslMode: "preferred",
    });
  });
});
