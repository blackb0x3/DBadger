import { describe, it, expect, vi, beforeEach } from "vitest";

import {
  clearCompletionCache,
  fetchCompletionEntities,
  getCompletionEntities,
  setCompletionEntities,
  setConnectionContext,
  clearConnectionContext,
  ensureEntitiesLoaded,
} from "../lib/completions";
import type { ConnectionConfig, SchemaNode } from "../types";

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function makeNode(
  label: string,
  kind: SchemaNode["kind"],
  leaf = false,
  path = [label],
  meta?: SchemaNode["meta"],
): SchemaNode {
  return { id: path.join(":"), label, kind, leaf, path, meta };
}

const PG_CONNECTION: ConnectionConfig = {
  id: "pg-1",
  name: "Postgres",
  kind: "postgresql",
  host: "localhost",
  port: 5432,
  database: "app",
  username: "u",
  password: "",
  ssl: false,
};

const MONGO_CONNECTION: ConnectionConfig = {
  id: "mg-1",
  name: "Mongo",
  kind: "mongodb",
  connectionString: "mongodb://localhost:27017",
  database: "app",
};

const NEO4J_CONNECTION: ConnectionConfig = {
  id: "n4j-1",
  name: "Neo4j",
  kind: "neo4j",
  uri: "bolt://localhost:7687",
  username: "neo4j",
  password: "",
  database: "neo4j",
};

const AZURE_SQL_CONNECTION: ConnectionConfig = {
  id: "az-1",
  name: "Azure SQL",
  kind: "azuresql",
  server: "myserver.database.windows.net",
  port: 1433,
  database: "mydb",
  encrypt: true,
  trustServerCertificate: false,
  schemaVisibility: "dboOnly",
  auth: { mode: "sql", username: "u", password: "" },
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Reset module-level cache between tests.
  clearCompletionCache(PG_CONNECTION.id);
  clearCompletionCache(MONGO_CONNECTION.id);
  clearCompletionCache(NEO4J_CONNECTION.id);
  clearCompletionCache(AZURE_SQL_CONNECTION.id);
  clearConnectionContext();
});

describe("fetchCompletionEntities — PostgreSQL (target database filter)", () => {
  it("returns table and view entities from the target database schema", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) {
          // root: two databases, only "app" should be traversed
          return [makeNode("app", "database"), makeNode("other", "database")];
        }
        if (node.label === "app") {
          return [makeNode("public", "schema")];
        }
        if (node.label === "public") {
          return [
            makeNode("users", "table", false, ["app", "public", "users"]),
            makeNode("orders", "table", false, ["app", "public", "orders"]),
            makeNode("active_users", "view", false, [
              "app",
              "public",
              "active_users",
            ]),
          ];
        }
        if (node.label === "users") {
          return [
            makeNode("id", "column", true, ["app", "public", "users", "id"], {
              dataType: "integer",
              nullable: "false",
            }),
          ];
        }
        return [];
      },
    );

    const entities = await fetchCompletionEntities(PG_CONNECTION, loadSchema);

    const labels = entities.map((e) => e.label);
    expect(labels).toContain("users");
    expect(labels).toContain("orders");
    expect(labels).toContain("active_users");
    expect(labels).toContain("id");
    expect(entities.find((e) => e.label === "id")?.qualifier).toBe(
      "public.users",
    );
    // "other" database should not have been traversed
    expect(labels).not.toContain("other");
  });

  it("includes the correct kind for each entity", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) return [makeNode("app", "database")];
        if (node.label === "app") return [makeNode("public", "schema")];
        return [
          makeNode("users", "table"),
          makeNode("v_users", "view"),
          makeNode("fn_greet", "function"),
          makeNode("sp_run", "procedure"),
        ];
      },
    );

    const entities = await fetchCompletionEntities(PG_CONNECTION, loadSchema);

    expect(entities.find((e) => e.label === "users")?.kind).toBe("table");
    expect(entities.find((e) => e.label === "v_users")?.kind).toBe("view");
    expect(entities.find((e) => e.label === "fn_greet")?.kind).toBe("function");
    expect(entities.find((e) => e.label === "sp_run")?.kind).toBe("procedure");
  });

  it("does not traverse the 'other' database when target database is set", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node)
          return [makeNode("app", "database"), makeNode("other", "database")];
        if (node.label === "app") return [makeNode("public", "schema")];
        if (node.label === "public") return [makeNode("users", "table")];
        return [makeNode("secret_table", "table")];
      },
    );

    await fetchCompletionEntities(PG_CONNECTION, loadSchema);

    // loadSchema should have been called for root, "app", and "public" — never for "other"
    const nodeArgs = loadSchema.mock.calls.map((c) => c[1]?.label);
    expect(nodeArgs).not.toContain("other");
  });
});

describe("fetchCompletionEntities — MongoDB", () => {
  it("returns collection and sampled field entities from collection children", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) return [makeNode("app", "database")];
        if (node.label === "app") {
          return [makeNode("orders", "collection", false, ["app", "orders"])];
        }
        if (node.label === "orders") {
          return [
            makeNode("customer.email", "field", true, [
              "app",
              "orders",
              "customer.email",
            ]),
            makeNode("total", "field", true, ["app", "orders", "total"]),
          ];
        }
        return [];
      },
    );

    const entities = await fetchCompletionEntities(
      MONGO_CONNECTION,
      loadSchema,
    );
    expect(entities.map((entity) => entity.label)).toEqual([
      "orders",
      "customer.email",
      "total",
    ]);
    expect(
      entities.find((entity) => entity.label === "customer.email")?.parentLabel,
    ).toBe("orders");
    expect(
      entities.find((entity) => entity.label === "customer.email")?.qualifier,
    ).toBe("orders");
  });
});

describe("fetchCompletionEntities — Neo4j (leaf nodes at root level)", () => {
  it("includes labels, relationship types, and their property children", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) {
          return [
            makeNode("Person", "label", false, ["Person"]),
            makeNode("KNOWS", "relationshipType", false, ["KNOWS"]),
          ];
        }
        if (node.label === "Person") {
          return [makeNode("name", "property", true, ["Person", "name"])];
        }
        if (node.label === "KNOWS") {
          return [makeNode("since", "property", true, ["KNOWS", "since"])];
        }
        return [];
      },
    );

    const entities = await fetchCompletionEntities(
      NEO4J_CONNECTION,
      loadSchema,
    );
    const labels = entities.map((e) => e.label);
    expect(labels).toContain("Person");
    expect(labels).toContain("KNOWS");
    expect(labels).toContain("name");
    expect(labels).toContain("since");
    expect(entities.find((e) => e.label === "name")?.qualifier).toBe("Person");
    expect(entities.find((e) => e.label === "since")?.qualifier).toBe("KNOWS");
  });
});

describe("fetchCompletionEntities — Azure SQL (target database filter)", () => {
  it("only traverses the target database, skipping others", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) {
          return [makeNode("mydb", "database"), makeNode("master", "database")];
        }
        if (node.label === "mydb") return [makeNode("dbo", "schema")];
        if (node.label === "dbo")
          return [makeNode("customers", "table"), makeNode("v_sales", "view")];
        return [];
      },
    );

    const entities = await fetchCompletionEntities(
      AZURE_SQL_CONNECTION,
      loadSchema,
    );
    const labels = entities.map((e) => e.label);

    expect(labels).toContain("customers");
    expect(labels).toContain("v_sales");

    // master database must not have been traversed
    const nodeArgs = loadSchema.mock.calls.map((c) => c[1]?.label);
    expect(nodeArgs).not.toContain("master");
  });

  it("returns an empty list when the target database is not present in root nodes", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) return [makeNode("other", "database")];
        return [];
      },
    );

    const entities = await fetchCompletionEntities(
      AZURE_SQL_CONNECTION,
      loadSchema,
    );
    expect(entities).toEqual([]);
  });
});

describe("fetchCompletionEntities — error resilience", () => {
  it("skips a schema whose level-2 fetch fails and continues with others", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) return [makeNode("app", "database")];
        if (node.label === "app")
          return [
            makeNode("bad_schema", "schema"),
            makeNode("good_schema", "schema"),
          ];
        if (node.label === "bad_schema") throw new Error("permission denied");
        if (node.label === "good_schema")
          return [makeNode("users", "table", true)];
        return [];
      },
    );

    const entities = await fetchCompletionEntities(PG_CONNECTION, loadSchema);
    expect(entities.map((e) => e.label)).toContain("users");
  });

  it("skips a table-level fetch that fails and continues with others", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) return [makeNode("app", "database")];
        if (node.label === "app")
          return [makeNode("s1", "schema"), makeNode("s2", "schema")];
        if (node.label === "s1") throw new Error("timeout");
        if (node.label === "s2") return [makeNode("orders", "table", true)];
        return [];
      },
    );

    const entities = await fetchCompletionEntities(PG_CONNECTION, loadSchema);
    expect(entities.map((e) => e.label)).toContain("orders");
  });
});

describe("fetchCompletionEntities — caching", () => {
  it("returns cached result on second call without re-invoking loadSchema", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) return [makeNode("app", "database")];
        if (node.label === "app") return [makeNode("public", "schema")];
        return [makeNode("users", "table", true)];
      },
    );

    await fetchCompletionEntities(PG_CONNECTION, loadSchema);
    const callCountAfterFirst = loadSchema.mock.calls.length;

    await fetchCompletionEntities(PG_CONNECTION, loadSchema);
    expect(loadSchema.mock.calls.length).toBe(callCountAfterFirst);
  });

  it("re-fetches after clearCompletionCache", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) return [makeNode("app", "database")];
        if (node.label === "app") return [makeNode("public", "schema")];
        return [makeNode("users", "table", true)];
      },
    );

    await fetchCompletionEntities(PG_CONNECTION, loadSchema);
    clearCompletionCache(PG_CONNECTION.id);
    await fetchCompletionEntities(PG_CONNECTION, loadSchema);

    // loadSchema should have been called twice (once per fetch)
    const rootCalls = loadSchema.mock.calls.filter((c) => !c[1]).length;
    expect(rootCalls).toBe(2);
  });
});

describe("setCompletionEntities / getCompletionEntities", () => {
  it("stores and retrieves entities", () => {
    const entities = [
      {
        label: "users",
        kind: "table" as const,
        detail: "Table",
        path: ["users"],
      },
    ];
    setCompletionEntities(entities);
    expect(getCompletionEntities()).toEqual(entities);
  });
});

describe("ensureEntitiesLoaded", () => {
  it("does nothing when connectionContext is not set", async () => {
    clearConnectionContext();
    setCompletionEntities([]);
    await ensureEntitiesLoaded();
    expect(getCompletionEntities()).toEqual([]);
  });

  it("loads entities via connectionContext when cache is empty", async () => {
    const loadSchema = vi.fn(
      async (_conn: ConnectionConfig, node?: SchemaNode) => {
        if (!node) return [makeNode("app", "database")];
        if (node.label === "app") return [makeNode("public", "schema")];
        return [makeNode("users", "table", true)];
      },
    );

    setCompletionEntities([]);
    // Prime the cache so fetchCompletionEntities doesn't use a stale entry
    clearCompletionCache(PG_CONNECTION.id);
    setConnectionContext(PG_CONNECTION, loadSchema);

    await ensureEntitiesLoaded();

    expect(getCompletionEntities().map((e) => e.label)).toContain("users");
  });

  it("skips the fetch when entities are already loaded", async () => {
    const loadSchema = vi.fn(async () => []);
    // setConnectionContext resets completionEntities, so set the context first
    // and then populate entities afterwards.
    setConnectionContext(PG_CONNECTION, loadSchema);
    setCompletionEntities([
      { label: "users", kind: "table", detail: "Table", path: ["users"] },
    ]);

    await ensureEntitiesLoaded();

    expect(loadSchema).not.toHaveBeenCalled();
  });
});
