import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/path", () => ({
  join: vi.fn(async (...parts: string[]) => parts.join("/")),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  exists: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

import {
  detectQueryParameters,
  makeStoredVariable,
  parseProjectVariablesFile,
  resolveQueryVariables,
} from "../lib/variables";
import type { StoredVariable } from "../types";

function variable(
  name: string,
  scope: StoredVariable["scope"],
  value: string | number | boolean,
): StoredVariable {
  const type = typeof value === "number"
    ? Number.isInteger(value) ? "integer" : "float"
    : typeof value === "boolean"
      ? "boolean"
      : "string";

  return makeStoredVariable({
    name,
    scope,
    type,
    isSecret: false,
    value,
    updatedAt: "2026-07-02T00:00:00.000Z",
  });
}

describe("query variable helpers", () => {
  it("detects SQL positional parameters outside strings and comments", () => {
    expect(
      detectQueryParameters(
        "select '?' as literal, ? as id -- ? ignored\n/* ? ignored */ where name = ?",
        "postgresql",
      ),
    ).toEqual([
      { name: "p1", mode: "positional", ordinal: 1 },
      { name: "p2", mode: "positional", ordinal: 2 },
    ]);
  });

  it("detects MongoDB and Neo4j named parameters", () => {
    expect(
      detectQueryParameters(
        JSON.stringify({
          filter: { userId: { $param: "user_id" } },
          ignored: { $param: "bad-name" },
        }),
        "mongodb",
      ),
    ).toEqual([{ name: "user_id", mode: "named" }]);

    expect(
      detectQueryParameters("MATCH (n {id: $user_id}) RETURN $user_id", "neo4j"),
    ).toEqual([{ name: "user_id", mode: "named" }]);
  });

  it("resolves PostgreSQL named variables as positional driver parameters", async () => {
    const result = await resolveQueryVariables({
      query: "SELECT * FROM users WHERE id = :id OR parent_id = :id",
      databaseKind: "postgresql",
      appVariables: [variable("id", "app", 42)],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([
      { name: "id", mode: "positional", ordinal: 1 },
    ]);
    expect(result.parameters).toEqual({
      positional: [{ type: "integer", value: 42 }],
    });
    expect(result.query).toBe("SELECT * FROM users WHERE id = $1 OR parent_id = $1");
  });

  it("ignores PostgreSQL casts and non-code named-variable-like text", () => {
    expect(
      detectQueryParameters(
        [
          "SELECT now()::date, ':string' AS literal, \"quoted :identifier\" AS quoted",
          "-- :comment",
          "/* :block */",
          "$$ :dollarQuoted $$",
          "$tag$ :taggedDollarQuoted $tag$",
        ].join("\n"),
        "postgresql",
      ),
    ).toEqual([]);
  });

  it("resolves SQLite named variables as numbered positional parameters", async () => {
    const result = await resolveQueryVariables({
      query: "SELECT :id AS id, :id AS parent_id, :name AS name",
      databaseKind: "sqlite",
      appVariables: [
        variable("id", "app", 42),
        variable("name", "app", "Ada"),
      ],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([
      { name: "id", mode: "positional", ordinal: 1 },
      { name: "name", mode: "positional", ordinal: 2 },
    ]);
    expect(result.parameters).toEqual({
      positional: [
        { type: "integer", value: 42 },
        { type: "string", value: "Ada" },
      ],
    });
    expect(result.query).toBe("SELECT ?1 AS id, ?1 AS parent_id, ?2 AS name");
  });

  it("resolves MySQL named variables as repeated positional parameters", async () => {
    const result = await resolveQueryVariables({
      query: "SELECT :id AS id, :id AS parent_id, :name AS name",
      databaseKind: "mysql",
      appVariables: [
        variable("id", "app", 42),
        variable("name", "app", "Ada"),
      ],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([
      { name: "id", mode: "positional", ordinal: 1 },
      { name: "id", mode: "positional", ordinal: 2 },
      { name: "name", mode: "positional", ordinal: 3 },
    ]);
    expect(result.parameters).toEqual({
      positional: [
        { type: "integer", value: 42 },
        { type: "integer", value: 42 },
        { type: "string", value: "Ada" },
      ],
    });
    expect(result.query).toBe("SELECT ? AS id, ? AS parent_id, ? AS name");
  });

  it("ignores SQLite non-code named-variable-like text", () => {
    expect(
      detectQueryParameters(
        [
          "SELECT ':string' AS literal, \"quoted :identifier\" AS quoted, `backtick :identifier`, [bracket :identifier]",
          "-- :comment",
          "/* :block */",
        ].join("\n"),
        "sqlite",
      ),
    ).toEqual([]);
  });

  it("reports missing PostgreSQL and SQLite named variables", async () => {
    const postgresql = await resolveQueryVariables({
      query: "SELECT :id",
      databaseKind: "postgresql",
      appVariables: [],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });
    const sqlite = await resolveQueryVariables({
      query: "SELECT :name",
      databaseKind: "sqlite",
      appVariables: [],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(postgresql.missing.map((entry) => entry.parameter.name)).toEqual(["id"]);
    expect(sqlite.missing.map((entry) => entry.parameter.name)).toEqual(["name"]);
  });

  it("does not treat SQL keywords as Azure SQL variables", async () => {
    const result = await resolveQueryVariables({
      query: "SELECT 1",
      databaseKind: "azuresql",
      appVariables: [variable("SELECT", "app", "ignored")],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([]);
    expect(result.parameters).toBeUndefined();
    expect(result.query).toBe("SELECT 1");
  });

  it("resolves Azure SQL named variables as positional driver parameters", async () => {
    const result = await resolveQueryVariables({
      query: "SELECT * FROM T WHERE Id = @id",
      databaseKind: "azuresql",
      appVariables: [variable("id", "app", 42)],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([
      { name: "id", mode: "positional", ordinal: 1 },
    ]);
    expect(result.parameters).toEqual({
      positional: [{ type: "integer", value: 42 }],
    });
    expect(result.query).toBe("SELECT * FROM T WHERE Id = @P1");
  });

  it("leaves Azure SQL query-declared variables query-owned", async () => {
    const result = await resolveQueryVariables({
      query: "DECLARE @id int = 1; SELECT @id",
      databaseKind: "azuresql",
      appVariables: [variable("id", "app", 42)],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([]);
    expect(result.parameters).toBeUndefined();
    expect(result.query).toBe("DECLARE @id int = 1; SELECT @id");
  });

  it("matches Azure SQL declarations case-sensitively", async () => {
    const result = await resolveQueryVariables({
      query: "DECLARE @Id int; SELECT @id",
      databaseKind: "azuresql",
      appVariables: [variable("id", "app", 42)],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([
      { name: "id", mode: "positional", ordinal: 1 },
    ]);
    expect(result.parameters).toEqual({
      positional: [{ type: "integer", value: 42 }],
    });
    expect(result.query).toBe("DECLARE @Id int; SELECT @P1");
  });

  it("suppresses all Azure SQL variables from multi-declare statements", async () => {
    const result = await resolveQueryVariables({
      query: "DECLARE @a int, @b nvarchar(50); SELECT @a, @b",
      databaseKind: "azuresql",
      appVariables: [variable("a", "app", 1), variable("b", "app", "two")],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([]);
    expect(result.parameters).toBeUndefined();
  });

  it("ignores Azure SQL system tokens and non-code parameter-like text", () => {
    expect(
      detectQueryParameters(
        [
          "SELECT @@ROWCOUNT AS rc, '@string' AS literal, [bracketed @x] AS name, \"quoted @y\" AS quoted",
          "-- @comment",
          "/* @block */",
        ].join("\n"),
        "azuresql",
      ),
    ).toEqual([]);
  });

  it("reuses repeated Azure SQL DBadger variables with one binding", async () => {
    const result = await resolveQueryVariables({
      query: "SELECT * FROM T WHERE id = @id OR parent_id = @id",
      databaseKind: "azuresql",
      appVariables: [variable("id", "app", 42)],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.detected).toEqual([
      { name: "id", mode: "positional", ordinal: 1 },
    ]);
    expect(result.parameters).toEqual({
      positional: [{ type: "integer", value: 42 }],
    });
    expect(result.query).toBe("SELECT * FROM T WHERE id = @P1 OR parent_id = @P1");
  });

  it("resolves scope precedence as session over tab over project over app", async () => {
    const result = await resolveQueryVariables({
      query: "MATCH (n {id: $id}) RETURN n",
      databaseKind: "neo4j",
      appVariables: [variable("id", "app", "app")],
      projectVariables: [variable("id", "project", "project")],
      tabVariables: [variable("id", "tab", "tab")],
      sessionVariables: [variable("id", "session", "session")],
    });

    expect(result.parameters).toEqual({
      named: {
        id: { type: "string", value: "session" },
      },
    });
  });

  it("builds SQL positional parameters by ordinal variable names", async () => {
    const result = await resolveQueryVariables({
      query: "select ? as id, ? as name",
      databaseKind: "sqlite",
      appVariables: [variable("p1", "app", 42), variable("p2", "app", "Ada")],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
    });

    expect(result.parameters).toEqual({
      positional: [
        { type: "integer", value: 42 },
        { type: "string", value: "Ada" },
      ],
    });
  });

  it("treats missing and unreadable secret variables as missing", async () => {
    const secret = makeStoredVariable({
      name: "token",
      scope: "app",
      type: "string",
      isSecret: true,
      value: "",
      keychainRef: "dbadger.variable.app.secret-1",
      updatedAt: "2026-07-02T00:00:00.000Z",
    });

    const result = await resolveQueryVariables({
      query: "RETURN $token, $missing",
      databaseKind: "neo4j",
      appVariables: [secret],
      projectVariables: [],
      tabVariables: [],
      sessionVariables: [],
      getSecretValue: vi.fn().mockRejectedValue(new Error("keychain unavailable")),
    });

    expect(result.missing.map((entry) => entry.parameter.name)).toEqual([
      "token",
      "missing",
    ]);
    expect(result.missing[0]).toMatchObject({ secretMissing: true });
  });

  it("normalizes project variable files and ignores malformed entries", () => {
    expect(
      parseProjectVariablesFile({
        version: 1,
        variables: [
          {
            id: "valid",
            name: "limit",
            scope: "app",
            type: "integer",
            isSecret: false,
            value: 25,
            updatedAt: "2026-07-02T00:00:00.000Z",
          },
          {
            id: "bad",
            name: "bad-name",
            scope: "project",
            type: "date",
            isSecret: false,
            value: "today",
          },
        ],
      }),
    ).toEqual([
      {
        id: "valid",
        name: "limit",
        scope: "project",
        type: "integer",
        isSecret: false,
        value: 25,
        updatedAt: "2026-07-02T00:00:00.000Z",
      },
    ]);
  });

  it("rejects unsafe variable names before storage", () => {
    expect(() =>
      makeStoredVariable({
        name: "bad-name",
        scope: "app",
        type: "string",
        isSecret: false,
        value: "x",
      }),
    ).toThrow(/Variable names/);
  });
});
