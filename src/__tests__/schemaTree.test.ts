import { describe, expect, it } from "vitest";

import {
  makeSchemaNodeKey,
  reconcileTreeState,
  resetTreeStateForConnection,
  shouldLoadRootNode,
  type SchemaTreeState,
} from "../lib/schemaTree";
import type { PostgreSqlConnection, SchemaNode } from "../types";

function connection(
  id: string,
  patch: Partial<PostgreSqlConnection> = {},
): PostgreSqlConnection {
  return {
    id,
    name: `Conn ${id}`,
    kind: "postgresql",
    host: "localhost",
    port: 5432,
    database: "test",
    username: "user",
    password: "pass",
    ssl: false,
    ...patch,
  };
}

function node(label: string, path: string[]): SchemaNode {
  return {
    id: label,
    label,
    kind: "table",
    leaf: true,
    path,
  };
}

describe("makeSchemaNodeKey", () => {
  it("creates a root key when no node is provided", () => {
    expect(makeSchemaNodeKey("conn-1")).toBe("conn-1:__root__");
  });

  it("creates a path-based key when a node is provided", () => {
    expect(makeSchemaNodeKey("conn-1", node("users", ["public", "users"]))).toBe(
      "conn-1:public/users",
    );
  });

  it("handles single-segment paths", () => {
    expect(makeSchemaNodeKey("c", node("schema", ["schema"]))).toBe("c:schema");
  });
});

describe("reconcileTreeState", () => {
  it("preserves unchanged connection tree state", () => {
    const current: SchemaTreeState = {
      [makeSchemaNodeKey("a")]: {
        expanded: true,
        loaded: true,
        loading: false,
        children: [node("users", ["public", "users"])],
      },
      [makeSchemaNodeKey("a", node("users", ["public", "users"]))]: {
        expanded: false,
        loaded: false,
        loading: false,
        children: [],
      },
    };

    const result = reconcileTreeState(current, [connection("a")], [connection("a")]);

    expect(result).toEqual(current);
  });

  it("drops tree state for removed connections", () => {
    const current: SchemaTreeState = {
      [makeSchemaNodeKey("a")]: {
        expanded: true,
        loaded: true,
        loading: false,
        children: [],
      },
      [makeSchemaNodeKey("b")]: {
        expanded: true,
        loaded: true,
        loading: false,
        children: [],
      },
    };

    const result = reconcileTreeState(
      current,
      [connection("a"), connection("b")],
      [connection("b")],
    );

    expect(result).toEqual({
      [makeSchemaNodeKey("b")]: current[makeSchemaNodeKey("b")],
    });
  });

  it("keeps only a reset root state when a connection changes", () => {
    const childNode = node("users", ["public", "users"]);
    const current: SchemaTreeState = {
      [makeSchemaNodeKey("a")]: {
        expanded: true,
        loaded: true,
        loading: false,
        children: [childNode],
        error: "stale",
      },
      [makeSchemaNodeKey("a", childNode)]: {
        expanded: true,
        loaded: true,
        loading: false,
        children: [],
      },
    };

    const result = reconcileTreeState(
      current,
      [connection("a")],
      [connection("a", { name: "Updated" })],
    );

    expect(result).toEqual({
      [makeSchemaNodeKey("a")]: {
        expanded: true,
        loaded: false,
        loading: false,
        children: [],
      },
    });
  });
});

describe("resetTreeStateForConnection", () => {
  it("clears a connection subtree and leaves other connections untouched", () => {
    const childNode = node("users", ["public", "users"]);
    const current: SchemaTreeState = {
      [makeSchemaNodeKey("a")]: {
        expanded: true,
        loaded: true,
        loading: false,
        children: [childNode],
      },
      [makeSchemaNodeKey("a", childNode)]: {
        expanded: true,
        loaded: true,
        loading: false,
        children: [],
      },
      [makeSchemaNodeKey("b")]: {
        expanded: false,
        loaded: false,
        loading: false,
        children: [],
      },
    };

    const result = resetTreeStateForConnection(current, "a");

    expect(result).toEqual({
      [makeSchemaNodeKey("b")]: current[makeSchemaNodeKey("b")],
      [makeSchemaNodeKey("a")]: {
        expanded: true,
        loaded: false,
        loading: false,
        children: [],
      },
    });
  });
});

describe("shouldLoadRootNode", () => {
  it("returns true for an expanded but unloaded root", () => {
    expect(
      shouldLoadRootNode({
        expanded: true,
        loaded: false,
        loading: false,
        children: [],
      }),
    ).toBe(true);
  });

  it("returns false for undefined state", () => {
    expect(shouldLoadRootNode(undefined)).toBe(false);
  });

  it("returns false when already loaded", () => {
    expect(
      shouldLoadRootNode({
        expanded: true,
        loaded: true,
        loading: false,
        children: [],
      }),
    ).toBe(false);
  });

  it("returns false when collapsed", () => {
    expect(
      shouldLoadRootNode({
        expanded: false,
        loaded: false,
        loading: false,
        children: [],
      }),
    ).toBe(false);
  });

  it("returns false for loading or failed roots", () => {
    expect(
      shouldLoadRootNode({
        expanded: true,
        loaded: false,
        loading: true,
        children: [],
      }),
    ).toBe(false);

    expect(
      shouldLoadRootNode({
        expanded: true,
        loaded: false,
        loading: false,
        children: [],
        error: "boom",
      }),
    ).toBe(false);
  });
});
