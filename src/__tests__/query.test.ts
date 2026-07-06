import { describe, expect, it } from "vitest";

import {
  databaseLabel,
  getConnectionForQueryTab,
  getDatabaseKindForQueryTab,
  getDefaultQuery,
  getDefaultQueryForQueryTab,
  getLanguageForConnection,
  getLanguageForQueryTab,
  getMongoSchemaDefaultQuery,
  isFileQueryTab,
  isQueryTabDirty,
  makeScratchpadSession,
  makeFileQueryTab,
  makeQueryTab,
  restoreScratchpadTab,
  shouldConfirmBeforeClosingQueryTab,
} from "../lib/query";
import type { ConnectionConfig, SchemaNode } from "../types";

function pgConn(name = "Dev"): ConnectionConfig {
  return {
    id: "pg-1",
    name,
    kind: "postgresql",
    host: "localhost",
    port: 5432,
    database: "test",
    username: "user",
    password: "pass",
    ssl: false,
  };
}

function mongoConn(database?: string): ConnectionConfig {
  return {
    id: "mongo-1",
    name: "Mongo",
    kind: "mongodb",
    connectionString: "mongodb://localhost:27017",
    ...(database ? { database } : {}),
  };
}

function schemaNode(
  label: string,
  kind: SchemaNode["kind"],
  path: string[],
  leaf = false,
): SchemaNode {
  return {
    id: path.join(":"),
    label,
    kind,
    leaf,
    path,
  };
}

describe("makeQueryTab", () => {
  it("creates scratchpad tabs by default", () => {
    const tab = makeQueryTab(0);

    expect(tab.source).toEqual({ kind: "scratchpad" });
    expect(tab.savedQuery).toBeUndefined();
  });

  it("uses global Untitled names when a connection is given", () => {
    const tab = makeQueryTab(2, pgConn("Prod"));
    expect(tab.title).toBe("Untitled 3");
    expect(tab.connectionId).toBe("pg-1");
    expect(tab.databaseKind).toBe("postgresql");
  });

  it("uses global Untitled names without a connection", () => {
    const tab = makeQueryTab(0);
    expect(tab.title).toBe("Untitled 1");
    expect(tab.connectionId).toBeUndefined();
  });
});

describe("makeFileQueryTab", () => {
  it("creates file-backed tabs with saved content tracking", () => {
    const tab = makeFileQueryTab({
      path: "/tmp/query.sql",
      title: "query.sql",
      query: "select 1;",
    });

    expect(tab.source).toEqual({ kind: "file", path: "/tmp/query.sql" });
    expect(tab.savedQuery).toBe("select 1;");
    expect(isFileQueryTab(tab)).toBe(true);
  });
});

describe("scratchpad sessions", () => {
  it("serializes only scratchpad tabs", () => {
    const scratchpad = {
      ...makeQueryTab(0),
      id: "scratch-1",
      title: "Notes",
      query: "select 1;",
    };
    const fileTab = makeFileQueryTab({
      path: "/tmp/query.sql",
      title: "query.sql",
      query: "select 2;",
    });

    expect(makeScratchpadSession([scratchpad, fileTab], scratchpad.id)).toEqual({
      tabs: [
        {
          id: "scratch-1",
          title: "Notes",
          query: "select 1;",
          connectionId: undefined,
        },
      ],
      activeTabId: "scratch-1",
    });
  });

  it("restores scratchpads as scratchpad query tabs", () => {
    expect(
      restoreScratchpadTab({
        id: "scratch-1",
        title: "Notes",
        connectionId: "pg-1",
        query: "select 1;",
      }),
    ).toEqual({
      id: "scratch-1",
      title: "Notes",
      connectionId: "pg-1",
      query: "select 1;",
      source: { kind: "scratchpad" },
    });
  });
});

describe("isFileQueryTab", () => {
  it("returns true for file-backed tabs", () => {
    const tab = makeFileQueryTab({
      path: "/tmp/q.sql",
      title: "q.sql",
      query: "",
    });
    expect(isFileQueryTab(tab)).toBe(true);
  });

  it("returns false for scratchpad tabs", () => {
    expect(isFileQueryTab(makeQueryTab(0))).toBe(false);
  });
});

describe("isQueryTabDirty", () => {
  it("returns false for scratchpads", () => {
    expect(isQueryTabDirty(makeQueryTab(0))).toBe(false);
  });

  it("returns false when a file tab matches its saved contents", () => {
    const tab = makeFileQueryTab({
      path: "/tmp/query.sql",
      title: "query.sql",
      query: "select 1;",
    });
    expect(isQueryTabDirty(tab)).toBe(false);
  });

  it("returns true when a file tab diverges from its saved contents", () => {
    const tab = makeFileQueryTab({
      path: "/tmp/query.sql",
      title: "query.sql",
      query: "select 1;",
    });

    expect(isQueryTabDirty({ ...tab, query: "select 2;" })).toBe(true);
  });
});

describe("shouldConfirmBeforeClosingQueryTab", () => {
  it("returns true for scratchpads with query content", () => {
    expect(shouldConfirmBeforeClosingQueryTab(makeQueryTab(0))).toBe(true);
  });

  it("returns false for blank scratchpads", () => {
    expect(
      shouldConfirmBeforeClosingQueryTab({ ...makeQueryTab(0), query: " \n\t " }),
    ).toBe(false);
  });

  it("uses file dirty state for file tabs", () => {
    const tab = makeFileQueryTab({
      path: "/tmp/query.sql",
      title: "query.sql",
      query: "select 1;",
    });

    expect(shouldConfirmBeforeClosingQueryTab(tab)).toBe(false);
    expect(
      shouldConfirmBeforeClosingQueryTab({ ...tab, query: "select 2;" }),
    ).toBe(true);
  });
});

describe("getLanguageForConnection", () => {
  it("returns sql for no connection", () => {
    expect(getLanguageForConnection(undefined)).toBe("sql");
  });

  it("returns sql for postgresql", () => {
    expect(getLanguageForConnection(pgConn())).toBe("sql");
  });

  it("returns json for mongodb", () => {
    expect(
      getLanguageForConnection({
        id: "m",
        name: "Mongo",
        kind: "mongodb",
        connectionString: "",
      }),
    ).toBe("json");
  });

  it("returns cypher for neo4j", () => {
    expect(
      getLanguageForConnection({
        id: "n",
        name: "Neo",
        kind: "neo4j",
        uri: "",
        username: "",
        password: "",
      }),
    ).toBe("cypher");
  });

  it("returns sql for azuresql", () => {
    expect(
      getLanguageForConnection({
        id: "az",
        name: "Azure",
        kind: "azuresql",
        server: "",
        port: 1433,
        database: "",
        encrypt: true,
        trustServerCertificate: false,
        schemaVisibility: "dboOnly",
        auth: { mode: "sql", username: "", password: "" },
      }),
    ).toBe("sql");
  });

  it("returns sql for sqlite", () => {
    expect(
      getLanguageForConnection({
        id: "s",
        name: "Lite",
        kind: "sqlite",
        filePath: "/tmp/db.sqlite",
      }),
    ).toBe("sql");
  });
});

describe("getDefaultQuery", () => {
  it("returns a SQL query for postgresql", () => {
    expect(getDefaultQuery(pgConn())).toContain("information_schema");
  });

  it("returns a JSON document for mongodb", () => {
    const q = getDefaultQuery({
      id: "m",
      name: "Mongo",
      kind: "mongodb",
      connectionString: "",
    });
    expect(() => JSON.parse(q)).not.toThrow();
  });

  it("returns a Cypher query for neo4j", () => {
    expect(
      getDefaultQuery({
        id: "n",
        name: "Neo",
        kind: "neo4j",
        uri: "",
        username: "",
        password: "",
      }),
    ).toContain("MATCH");
  });

  it("returns a SQL query for undefined connection", () => {
    expect(getDefaultQuery(undefined)).toContain("SELECT");
  });
});

describe("getMongoSchemaDefaultQuery", () => {
  it("uses the configured database, first collection, and first sampled field", async () => {
    const analytics = schemaNode("analytics", "database", ["analytics"]);
    const products = schemaNode("products", "collection", ["analytics", "products"]);
    const sku = schemaNode("Sku", "field", ["analytics", "products", "Sku"], true);

    const query = await getMongoSchemaDefaultQuery(
      mongoConn("analytics"),
      async (_connection, node) => {
        if (!node) {
          return [
            schemaNode("archive", "database", ["archive"]),
            analytics,
          ];
        }
        if (node === analytics) {
          return [products];
        }
        if (node === products) {
          return [sku];
        }
        return [];
      },
    );

    expect(JSON.parse(query)).toEqual({
      database: "analytics",
      collection: "products",
      operation: "find",
      filter: {
        Sku: { $param: "sku" },
      },
      limit: 25,
    });
  });

  it("falls back to the first database when no configured database exists", async () => {
    const archive = schemaNode("archive", "database", ["archive"]);
    const events = schemaNode("events", "collection", ["archive", "events"]);
    const eventId = schemaNode("eventId", "field", ["archive", "events", "eventId"], true);

    const query = await getMongoSchemaDefaultQuery(
      mongoConn(),
      async (_connection, node) => {
        if (!node) {
          return [archive];
        }
        if (node === archive) {
          return [events];
        }
        if (node === events) {
          return [eventId];
        }
        return [];
      },
    );

    expect(JSON.parse(query)).toMatchObject({
      database: "archive",
      collection: "events",
      filter: {
        eventId: { $param: "event_id" },
      },
    });
  });

  it("sanitizes nested field paths into stored-variable placeholder names", async () => {
    const app = schemaNode("app", "database", ["app"]);
    const users = schemaNode("users", "collection", ["app", "users"]);
    const email = schemaNode(
      "profile.email",
      "field",
      ["app", "users", "profile.email"],
      true,
    );

    const query = await getMongoSchemaDefaultQuery(
      mongoConn("app"),
      async (_connection, node) => {
        if (!node) {
          return [app];
        }
        if (node === app) {
          return [users];
        }
        if (node === users) {
          return [email];
        }
        return [];
      },
    );

    expect(JSON.parse(query)).toMatchObject({
      filter: {
        "profile.email": { $param: "profile_email" },
      },
    });
  });

  it("keeps an empty filter when no sampled fields are available", async () => {
    const app = schemaNode("app", "database", ["app"]);
    const logs = schemaNode("logs", "collection", ["app", "logs"]);

    const query = await getMongoSchemaDefaultQuery(
      mongoConn("app"),
      async (_connection, node) => {
        if (!node) {
          return [app];
        }
        if (node === app) {
          return [logs];
        }
        return [];
      },
    );

    expect(JSON.parse(query)).toMatchObject({
      database: "app",
      collection: "logs",
      filter: {},
    });
  });

  it("rejects when schema data cannot identify a collection", async () => {
    await expect(
      getMongoSchemaDefaultQuery(
        mongoConn("app"),
        async () => [schemaNode("app", "database", ["app"])],
      ),
    ).rejects.toThrow("collection");
  });
});

describe("getConnectionForQueryTab", () => {
  it("resolves a tab-specific connection", () => {
    const connection = pgConn("App");
    const tab = {
      ...makeQueryTab(0),
      connectionId: connection.id,
    };

    expect(getConnectionForQueryTab(tab, [connection])).toBe(connection);
  });

  it("returns undefined for an unassigned tab", () => {
    const tab = makeQueryTab(0);

    expect(getConnectionForQueryTab(tab, [pgConn()])).toBeUndefined();
  });
});

describe("query tab database kind helpers", () => {
  it("uses a selected connection before a persisted tab database kind", () => {
    const connection = pgConn("App");
    const tab = {
      ...makeQueryTab(0, undefined, "mongodb"),
      connectionId: connection.id,
    };

    expect(getDatabaseKindForQueryTab(tab, [connection])).toBe("postgresql");
    expect(getLanguageForQueryTab(tab, [connection])).toBe("sql");
    expect(getDefaultQueryForQueryTab(tab, [connection])).toContain(
      "information_schema",
    );
  });

  it("uses tab database kind when no connection is selected", () => {
    const tab = makeQueryTab(0, undefined, "mongodb");

    expect(getDatabaseKindForQueryTab(tab, [])).toBe("mongodb");
    expect(getLanguageForQueryTab(tab, [])).toBe("json");
    expect(() => JSON.parse(getDefaultQueryForQueryTab(tab, []))).not.toThrow();
  });

  it("falls back safely when no tab type is available", () => {
    const tab = makeQueryTab(0);

    expect(getDatabaseKindForQueryTab(tab, [])).toBeUndefined();
    expect(getLanguageForQueryTab(tab, [])).toBe("sql");
    expect(getDefaultQueryForQueryTab(tab, [])).toContain("SELECT");
  });
});

describe("databaseLabel", () => {
  it("maps all database kinds to readable labels", () => {
    expect(databaseLabel("postgresql")).toBe("PostgreSQL");
    expect(databaseLabel("sqlite")).toBe("SQLite");
    expect(databaseLabel("mongodb")).toBe("MongoDB");
    expect(databaseLabel("neo4j")).toBe("Neo4j");
    expect(databaseLabel("azuresql")).toBe("Azure SQL");
  });
});
