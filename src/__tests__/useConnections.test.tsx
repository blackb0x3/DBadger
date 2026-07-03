// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("../lib/connections", () => ({
  loadConnections: vi.fn(),
  saveConnections: vi.fn(),
}));

vi.mock("../lib/ipc", () => ({
  invokeFetchSchema: vi.fn(),
  invokeTestConnection: vi.fn(),
}));

import { useConnections } from "../hooks/useConnections";
import { invokeFetchSchema } from "../lib/ipc";
import {
  resetLoggerForTests,
  setLoggerSink,
  type LogEntry,
} from "../lib/logger";
import type { ConnectionConfig, SchemaNode } from "../types";

const connection: ConnectionConfig = {
  id: "conn-1",
  name: "Main",
  kind: "postgresql",
  host: "localhost",
  port: 5432,
  database: "app",
  username: "user",
  password: "pass",
  ssl: false,
};

const rootNode: SchemaNode = {
  id: "public",
  label: "public",
  kind: "schema",
  leaf: false,
  path: ["app", "public"],
};

const mockInvokeFetchSchema = vi.mocked(invokeFetchSchema);

describe("useConnections schema cache", () => {
  let container: HTMLDivElement;
  let root: Root;
  let current!: ReturnType<typeof useConnections>;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    setLoggerSink(() => undefined);

    function Wrapper() {
      current = useConnections(vi.fn());
      return null;
    }

    root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
    resetLoggerForTests();
  });

  it("returns cached successful schema loads for the same connection and node", async () => {
    mockInvokeFetchSchema.mockResolvedValue([rootNode]);

    await expect(current.handleLoadSchema(connection)).resolves.toEqual([rootNode]);
    await expect(current.handleLoadSchema(connection)).resolves.toEqual([rootNode]);

    expect(mockInvokeFetchSchema).toHaveBeenCalledTimes(1);
  });

  it("shares an in-flight schema request for concurrent duplicate loads", async () => {
    let resolveSchema!: (nodes: SchemaNode[]) => void;
    mockInvokeFetchSchema.mockReturnValue(
      new Promise((resolve) => {
        resolveSchema = resolve;
      }),
    );

    const first = current.handleLoadSchema(connection);
    const second = current.handleLoadSchema(connection);
    expect(mockInvokeFetchSchema).toHaveBeenCalledTimes(1);

    resolveSchema([rootNode]);

    await expect(first).resolves.toEqual([rootNode]);
    await expect(second).resolves.toEqual([rootNode]);
  });

  it("invalidates cached schema data for explicit refresh", async () => {
    mockInvokeFetchSchema
      .mockResolvedValueOnce([rootNode])
      .mockResolvedValueOnce([]);

    await current.handleLoadSchema(connection);
    current.invalidateSchemaCache(connection.id);
    await current.handleLoadSchema(connection);

    expect(mockInvokeFetchSchema).toHaveBeenCalledTimes(2);
  });

  it("does not cache failed schema loads", async () => {
    mockInvokeFetchSchema
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce([rootNode]);

    await expect(current.handleLoadSchema(connection)).rejects.toThrow("boom");
    await expect(current.handleLoadSchema(connection)).resolves.toEqual([rootNode]);

    expect(mockInvokeFetchSchema).toHaveBeenCalledTimes(2);
  });

  it("fetches again when the connection signature changes", async () => {
    mockInvokeFetchSchema
      .mockResolvedValueOnce([rootNode])
      .mockResolvedValueOnce([]);

    await current.handleLoadSchema(connection);
    await current.handleLoadSchema({
      ...connection,
      host: "db.example.test",
    });

    expect(mockInvokeFetchSchema).toHaveBeenCalledTimes(2);
  });

  it("logs root schema loads at info and child schema loads only at debug", async () => {
    const logEntries: LogEntry[] = [];
    setLoggerSink((entry) => logEntries.push(entry));
    mockInvokeFetchSchema.mockResolvedValue([rootNode]);

    await current.handleLoadSchema(connection);
    await current.handleLoadSchema(connection, rootNode);

    expect(logEntries.map((entry) => entry.event)).toEqual([
      "schema.load.start",
      "schema.load.success",
    ]);
    expect(mockInvokeFetchSchema).toHaveBeenCalledTimes(2);
  });
});
