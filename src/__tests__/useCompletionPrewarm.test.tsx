// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type CompletionPrewarmState,
  useCompletionPrewarm,
} from "../hooks/useCompletionPrewarm";
import {
  clearCompletionCache,
  clearConnectionContext,
  ensureEntitiesLoaded,
  getCompletionEntities,
  setCompletionEntities,
} from "../lib/completions";
import type { ConnectionConfig, SchemaNode } from "../types";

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

const OTHER_PG_CONNECTION: ConnectionConfig = {
  ...PG_CONNECTION,
  id: "pg-2",
  name: "Reporting",
  database: "reporting",
};

function makeNode(
  label: string,
  kind: SchemaNode["kind"],
  leaf = false,
  path = [label],
): SchemaNode {
  return { id: path.join(":"), label, kind, leaf, path };
}

function createSchemaLoader() {
  return vi.fn(async (connection: ConnectionConfig, node?: SchemaNode) => {
    const database = connection.kind === "postgresql" ? connection.database : "app";

    if (!node) {
      return [makeNode(database, "database")];
    }

    if (node.label === database) {
      return [makeNode("public", "schema", false, [database, "public"])];
    }

    if (node.label === "public") {
      return [
        makeNode(`${connection.id}-users`, "table", true, [
          database,
          "public",
          `${connection.id}-users`,
        ]),
      ];
    }

    return [];
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

function TestHarness({
  connection,
  contextKey,
  onLoadSchema,
  onState,
}: {
  connection?: ConnectionConfig;
  contextKey: string;
  onLoadSchema: (connection: ConnectionConfig, node?: SchemaNode) => Promise<SchemaNode[]>;
  onState?: (state: CompletionPrewarmState) => void;
}) {
  const state = useCompletionPrewarm({
    connection,
    contextKey,
    onLoadSchema,
    configureConnectionContext: true,
    clearContextOnMissingConnection: true,
  });
  onState?.(state);

  return null;
}

async function renderHarness(
  root: Root,
  props: Parameters<typeof TestHarness>[0],
) {
  await act(async () => {
    root.render(createElement(TestHarness, props));
  });
}

describe("useCompletionPrewarm", () => {
  let container: HTMLElement;
  let root: Root;

  beforeEach(() => {
    clearCompletionCache(PG_CONNECTION.id);
    clearCompletionCache(OTHER_PG_CONNECTION.id);
    clearConnectionContext();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.removeChild(container);
    clearConnectionContext();
  });

  it("loads entities when a connected tab appears after an empty editor state", async () => {
    const loadSchema = createSchemaLoader();

    await renderHarness(root, {
      connection: undefined,
      contextKey: "no-active-tab",
      onLoadSchema: loadSchema,
    });
    expect(getCompletionEntities()).toEqual([]);

    await renderHarness(root, {
      connection: PG_CONNECTION,
      contextKey: "tab-1:pg-1",
      onLoadSchema: loadSchema,
    });

    expect(getCompletionEntities().map((entity) => entity.label)).toContain(
      "pg-1-users",
    );
  });

  it("reports loading while schema completion entities are being populated", async () => {
    const rootNodes = deferred<SchemaNode[]>();
    let currentState: CompletionPrewarmState | undefined;
    const database = PG_CONNECTION.database;
    const loadSchema = vi.fn(
      async (connection: ConnectionConfig, node?: SchemaNode) => {
        if (!node) {
          return rootNodes.promise;
        }

        if (node.label === database) {
          return [makeNode("public", "schema", false, [database, "public"])];
        }

        return [
          makeNode(`${connection.id}-users`, "table", true, [
            database,
            "public",
            `${connection.id}-users`,
          ]),
        ];
      },
    );

    await renderHarness(root, {
      connection: PG_CONNECTION,
      contextKey: "tab-1:pg-1",
      onLoadSchema: loadSchema,
      onState: (state) => {
        currentState = state;
      },
    });

    expect(currentState).toMatchObject({
      status: "loading",
      entityCount: 0,
      connectionId: PG_CONNECTION.id,
    });

    await act(async () => {
      rootNodes.resolve([makeNode(PG_CONNECTION.database, "database")]);
      await rootNodes.promise;
    });

    expect(currentState).toMatchObject({
      status: "ready",
      entityCount: 1,
      connectionId: PG_CONNECTION.id,
    });
  });

  it("refreshes a new tab context even when the connection id is unchanged", async () => {
    const loadSchema = createSchemaLoader();

    await renderHarness(root, {
      connection: PG_CONNECTION,
      contextKey: "tab-1:pg-1",
      onLoadSchema: loadSchema,
    });
    expect(getCompletionEntities().map((entity) => entity.label)).toContain(
      "pg-1-users",
    );

    setCompletionEntities([]);

    await renderHarness(root, {
      connection: PG_CONNECTION,
      contextKey: "tab-2:pg-1",
      onLoadSchema: loadSchema,
    });

    expect(getCompletionEntities().map((entity) => entity.label)).toContain(
      "pg-1-users",
    );
    expect(loadSchema.mock.calls.filter((call) => !call[1])).toHaveLength(1);
  });

  it("replaces entities when the active tab changes connections", async () => {
    const loadSchema = createSchemaLoader();

    await renderHarness(root, {
      connection: PG_CONNECTION,
      contextKey: "tab-1:pg-1",
      onLoadSchema: loadSchema,
    });
    expect(getCompletionEntities().map((entity) => entity.label)).toContain(
      "pg-1-users",
    );

    await renderHarness(root, {
      connection: OTHER_PG_CONNECTION,
      contextKey: "tab-1:pg-2",
      onLoadSchema: loadSchema,
    });

    const labels = getCompletionEntities().map((entity) => entity.label);
    expect(labels).toContain("pg-2-users");
    expect(labels).not.toContain("pg-1-users");
  });

  it("clears entities and fallback loading context when the active tab has no connection", async () => {
    const loadSchema = createSchemaLoader();

    await renderHarness(root, {
      connection: PG_CONNECTION,
      contextKey: "tab-1:pg-1",
      onLoadSchema: loadSchema,
    });
    expect(getCompletionEntities()).not.toEqual([]);

    await renderHarness(root, {
      connection: undefined,
      contextKey: "tab-1:none",
      onLoadSchema: loadSchema,
    });

    expect(getCompletionEntities()).toEqual([]);

    setCompletionEntities([]);
    await ensureEntitiesLoaded();

    expect(getCompletionEntities()).toEqual([]);
  });
});
