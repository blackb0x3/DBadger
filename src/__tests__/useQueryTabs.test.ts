// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock("@tauri-apps/api/path", () => ({
  join: (...parts: string[]) => Promise.resolve(parts.join("/")),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppConfig: 1 },
  exists: vi.fn().mockResolvedValue(false),
  mkdir: vi.fn().mockResolvedValue(undefined),
  readTextFile: vi.fn().mockResolvedValue("{}"),
  writeTextFile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  message: vi.fn(),
}));

vi.mock("../lib/ipc", () => ({
  invokeExecuteQuery: vi.fn(),
  invokeCancelQuery: vi.fn(),
  invokeGetSecretVariable: vi.fn(),
}));

vi.mock("../lib/projectFiles", () => ({
  pickQueryFile: vi.fn(),
  promptSaveQueryFile: vi.fn(),
  readQueryFile: vi.fn(),
  writeQueryFile: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Imports
// ---------------------------------------------------------------------------

import { message } from "@tauri-apps/plugin-dialog";
import { invokeExecuteQuery } from "../lib/ipc";
import {
  promptSaveQueryFile,
  readQueryFile,
  writeQueryFile,
} from "../lib/projectFiles";
import { makeStoredVariable } from "../lib/variables";
import { useQueryTabs } from "../hooks/useQueryTabs";
import type {
  AppSettings,
  ConnectionConfig,
  QueryExecutionResult,
  QueryHistoryEntry,
  ScratchpadSession,
  QueryWorkspaceTab,
} from "../types";

// ---------------------------------------------------------------------------
// Fixtures — defined at module scope so references are stable across renders
// ---------------------------------------------------------------------------

const settings: AppSettings = {
  workspace: {
    tabSwitchingMode: "cycle",
    scratchpadSession: { tabs: [], activeTabId: undefined },
    restoreProjectOnLaunch: false,
    restoreScratchpadOnLaunch: false,
    confirmBeforeClosingDirtyTabs: false,
    confirmBeforeClosingWindow: false,
    rememberActiveConnection: false,
    defaultNewTabConnectionMode: "none",
    activeConnectionId: undefined,
  },
  editor: {
    wordWrap: "off",
    lineNumbers: true,
    renderWhitespace: "none",
    scrollBeyondLastLine: false,
    tabSize: 2,
    insertSpaces: true,
    fontSize: 14,
    lineHeight: 20,
    minimap: false,
    fontLigatures: false,
  },
  results: {
    showColumnTypes: true,
    showRowNumbers: true,
    rowLimit: 1000,
    initialActivePane: "firstResult",
    rememberLastOutputFormat: false,
    defaultOutputFormats: {
      postgresql: "table",
      mysql: "table",
      sqlite: "table",
      mongodb: "json",
      neo4j: "json",
      azuresql: "table",
    },
  },
  layout: {
    toolWindows: {
      leftDock: { order: [] },
      rightDock: { order: [] },
      floatingModals: [],
      openIds: [],
    },
    toolWindowDefaults: {
      projectFiles: { openOnStartup: false, defaultSide: "left" },
      databaseSchemas: { openOnStartup: false, defaultSide: "left" },
      searchResults: { openOnStartup: false, defaultSide: "left" },
      queryHistory: { openOnStartup: false, defaultSide: "right" },
      snippets: { openOnStartup: false, defaultSide: "right" },
      diagnosticsLogs: { openOnStartup: false, defaultSide: "right" },
      storedVariables: { openOnStartup: false, defaultSide: "right" },
    },
    editorResultsPaneRatio: 0.5,
  },
  notifications: {
    maxVisibleToasts: 3,
    successToastDurationMs: 3000,
    errorToastDurationMs: 5000,
  },
  appearance: {
    appColorScheme: "dbadger-dark",
    editorColorScheme: "dbadger-dark",
  },
  project: {
    showHiddenFiles: false,
    fileFilterMode: "all",
    restoreExpandedFolders: false,
    findReplaceAutoRefresh: true,
    expandedPaths: [],
  },
  queryHistory: {
    enabled: true,
    recordQueryText: true,
    recordResultSnapshots: true,
    snapshotRowLimit: 100,
    recordFailedQueries: true,
    maxEntries: 500,
    maxAgeDays: 30,
    entries: [],
  },
  diagnostics: {
    debugConsoleLogging: false,
  },
  variables: {
    app: [],
  },
  snippets: {
    app: [],
  },
  recentFiles: [],
  recentProjects: [],
  activeProjectRootPath: undefined,
};

const activeNewTabSettings: AppSettings = {
  ...settings,
  workspace: {
    ...settings.workspace,
    defaultNewTabConnectionMode: "active",
  },
};

/** Stable empty connections array — reused across tests to avoid reference churn. */
const NO_CONNECTIONS: ConnectionConfig[] = [];

const postgresConnections: ConnectionConfig[] = [
  {
    id: "conn-1",
    name: "Test DB",
    kind: "postgresql",
    host: "localhost",
    port: 5432,
    database: "test",
    username: "user",
    password: "pass",
    ssl: false,
  },
];

const sqliteConnections: ConnectionConfig[] = [
  {
    id: "sqlite-1",
    name: "SQLite",
    kind: "sqlite",
    filePath: ":memory:",
  },
];

const mixedConnections: ConnectionConfig[] = [
  postgresConnections[0]!,
  {
    id: "mongo-1",
    name: "Analytics Mongo",
    kind: "mongodb",
    connectionString: "mongodb://localhost:27017",
    database: "analytics",
  },
  {
    id: "mongo-2",
    name: "Archive Mongo",
    kind: "mongodb",
    connectionString: "mongodb://localhost:27018",
  },
];

const azureSqlConnections: ConnectionConfig[] = [
  {
    id: "azure-1",
    name: "Azure SQL",
    kind: "azuresql",
    server: "localhost",
    port: 1433,
    database: "test",
    encrypt: true,
    trustServerCertificate: false,
    schemaVisibility: "dboOnly",
    auth: {
      mode: "sql",
      username: "user",
      password: "pass",
    },
  },
];

const noopToast = vi.fn();
const mockMessage = vi.mocked(message);
const mockPromptSaveQueryFile = vi.mocked(promptSaveQueryFile);
const mockReadQueryFile = vi.mocked(readQueryFile);
const mockWriteQueryFile = vi.mocked(writeQueryFile);

function makeResult(): QueryExecutionResult {
  return { resultSets: [], logs: [], executionTimeMs: 1 };
}

function makeTableResult(value: number): QueryExecutionResult {
  return {
    resultSets: [
      {
        id: "result-1",
        label: "Result 1",
        result: {
          kind: "table",
          columns: [{ key: "value", name: "value", dataType: "int4" }],
          rows: [{ value }],
          rowCount: 1,
        },
      },
    ],
    logs: [],
    executionTimeMs: 1,
  };
}

function makeMultiResult(): QueryExecutionResult {
  return {
    resultSets: [
      {
        id: "result-1",
        label: "Result 1",
        result: {
          kind: "table",
          columns: [{ key: "value", name: "value", dataType: "int4" }],
          rows: [{ value: 1 }],
          rowCount: 1,
        },
      },
      {
        id: "result-2",
        label: "Result 2",
        result: {
          kind: "table",
          columns: [{ key: "value", name: "value", dataType: "int4" }],
          rows: [{ value: 2 }],
          rowCount: 1,
        },
      },
    ],
    logs: [
      {
        id: "log-1",
        tone: "info",
        title: "Log",
        message: "ok",
      },
    ],
    executionTimeMs: 1,
  };
}

function storedVariable(name: string, value: string | number) {
  return makeStoredVariable({
    name,
    scope: "app",
    type: typeof value === "number" ? "integer" : "string",
    isSecret: false,
    value,
    updatedAt: "2026-07-02T00:00:00.000Z",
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useQueryTabs", () => {
  let container: HTMLElement;

  beforeEach(() => {
    vi.clearAllMocks();
    mockReadQueryFile.mockResolvedValue({
      path: "/tmp/project/report.sql",
      name: "report.sql",
      query: "select 1;",
    });
    mockMessage.mockResolvedValue("Discard");
    mockPromptSaveQueryFile.mockResolvedValue("/tmp/project/scratch.sql");
    mockWriteQueryFile.mockResolvedValue({
      path: "/tmp/project/scratch.sql",
      name: "scratch.sql",
    });
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it("addTab creates a new scratchpad tab and makes it active", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;

    // IMPORTANT: Wrapper must be defined outside act() so its reference is stable,
    // otherwise the `connections` prop gets a fresh [] each render and triggers
    // an infinite useEffect loop via the connections sync effect.
    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));
    expect(tabs).toHaveLength(0);

    act(() => addTab());

    expect(tabs).toHaveLength(1);
    expect(activeTabId).toBe(tabs[0]?.id);
    expect(tabs[0]?.source.kind).toBe("scratchpad");
    expect(tabs[0]?.title).toBe("Untitled 1");

    act(() => root.unmount());
  });

  it("addTab creates ordinary scratchpad names globally", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: () => void;

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      addTab = r.addTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    act(() => addTab());

    expect(tabs.map((tab) => tab.title)).toEqual(["Untitled 1", "Untitled 2"]);

    act(() => root.unmount());
  });

  it("Ctrl+T requests the new-tab chooser instead of creating a tab directly", () => {
    const onRequestNewTab = vi.fn();
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
        { onRequestNewTab },
      );
      tabs = r.tabs;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "t",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(onRequestNewTab).toHaveBeenCalledOnce();
    expect(tabs).toHaveLength(0);

    act(() => root.unmount());
  });

  it("addTab with databaseKind chooses the first matching connection and typed default query", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        mixedConnections,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      addTab = r.addTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab({ databaseKind: "mongodb" }));

    expect(tabs[0]).toMatchObject({
      title: "Untitled 1",
      connectionId: "mongo-1",
      databaseKind: "mongodb",
      source: { kind: "scratchpad" },
    });
    expect(() => JSON.parse(tabs[0]?.query ?? "")).not.toThrow();

    act(() => root.unmount());
  });

  it("addTab with an unmatched databaseKind creates an unconnected typed tab", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      addTab = r.addTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab({ databaseKind: "neo4j" }));

    expect(tabs[0]).toMatchObject({
      connectionId: undefined,
      databaseKind: "neo4j",
      query: expect.stringContaining("MATCH"),
      source: { kind: "scratchpad" },
    });

    act(() => root.unmount());
  });

  it("addTab can create a scratchpad with initial query and connection", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let activeTabId: string | undefined = undefined;
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab({ query: "SELECT * FROM history", connectionId: "conn-1" }));

    expect(tabs).toHaveLength(1);
    expect(activeTabId).toBe(tabs[0]?.id);
    expect(tabs[0]).toMatchObject({
      connectionId: "conn-1",
      query: "SELECT * FROM history",
      source: { kind: "scratchpad" },
    });

    act(() => root.unmount());
  });

  it("records an editor navigation target when opening a new file tab", async () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let activeTabId: string | undefined = undefined;
    let pendingTarget: ReturnType<typeof useQueryTabs>["pendingEditorNavigationTarget"];
    let openFile!: ReturnType<typeof useQueryTabs>["openFile"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        "/tmp/project",
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      activeTabId = r.activeTabId;
      pendingTarget = r.pendingEditorNavigationTarget;
      openFile = r.openFile;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    await act(async () => {
      await openFile("/tmp/project/report.sql", {
        lineNumber: 7,
        column: 12,
      });
    });

    expect(tabs).toHaveLength(1);
    expect(activeTabId).toBe(tabs[0]?.id);
    expect(pendingTarget).toEqual({
      path: "/tmp/project/report.sql",
      lineNumber: 7,
      column: 12,
    });

    act(() => root.unmount());
  });

  it("records an editor navigation target when reopening an existing file tab", async () => {
    let activeTabId: string | undefined = undefined;
    let pendingTarget: ReturnType<typeof useQueryTabs>["pendingEditorNavigationTarget"];
    let openFile!: ReturnType<typeof useQueryTabs>["openFile"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        "/tmp/project",
        settings,
        noopToast,
        false,
      );
      activeTabId = r.activeTabId;
      pendingTarget = r.pendingEditorNavigationTarget;
      openFile = r.openFile;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    await act(async () => {
      await openFile("/tmp/project/report.sql");
    });
    const firstActiveTabId = activeTabId;

    await act(async () => {
      await openFile("/tmp/project/report.sql", {
        lineNumber: 9,
        column: 3,
      });
    });

    expect(activeTabId).toBe(firstActiveTabId);
    expect(pendingTarget).toEqual({
      path: "/tmp/project/report.sql",
      lineNumber: 9,
      column: 3,
    });
    expect(mockReadQueryFile).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
  });

  it("addTab keeps explicit title and query overrides", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        mixedConnections,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      addTab = r.addTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() =>
      addTab({
        title: "Monthly Revenue",
        query: "SELECT 1;",
        databaseKind: "mongodb",
      }),
    );

    expect(tabs[0]).toMatchObject({
      title: "Monthly Revenue",
      query: "SELECT 1;",
      connectionId: "mongo-1",
      databaseKind: "mongodb",
    });

    act(() => root.unmount());
  });

  it("addTab can create a titled scratchpad from snippet content", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      addTab = r.addTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab({ title: "Monthly Revenue", query: "SELECT 1;" }));

    expect(tabs[0]).toMatchObject({
      title: "Monthly Revenue",
      query: "SELECT 1;",
      source: { kind: "scratchpad" },
    });

    act(() => root.unmount());
  });

  it("closeTab removes the tab workspace", async () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let workspaceTabs: QueryWorkspaceTab[] = [];
    let addTab!: () => void;
    let closeTab!: ReturnType<typeof useQueryTabs>["closeTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      workspaceTabs = r.workspaceTabs;
      addTab = r.addTab;
      closeTab = r.closeTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    act(() => addTab());
    expect(tabs).toHaveLength(2);

    const tabId = tabs[0]?.id ?? "";

    await act(async () => {
      await closeTab(tabId);
    });

    expect(tabs).toHaveLength(1);
    expect(workspaceTabs.some((entry) => entry.tab.id === tabId)).toBe(false);

    act(() => root.unmount());
  });

  it("Ctrl+W prompts before closing a dirty file tab", async () => {
    const confirmSettings: AppSettings = {
      ...settings,
      workspace: {
        ...settings.workspace,
        confirmBeforeClosingDirtyTabs: true,
      },
    };
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let openFile!: ReturnType<typeof useQueryTabs>["openFile"];
    let updateTab!: ReturnType<typeof useQueryTabs>["updateTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        confirmSettings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      openFile = r.openFile;
      updateTab = r.updateTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    await act(async () => {
      await openFile("/tmp/project/report.sql");
    });
    act(() => updateTab(tabs[0]?.id ?? "", { query: "select 2;" }));

    mockMessage.mockResolvedValueOnce("Cancel");
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "w",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockMessage).toHaveBeenCalledWith(
      "Save changes to report.sql before closing?",
      expect.objectContaining({ title: "Unsaved changes" }),
    );
    expect(tabs).toHaveLength(1);

    mockMessage.mockResolvedValueOnce("Discard");
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "w",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(tabs).toHaveLength(0);

    act(() => root.unmount());
  });

  it("closeTab prompts before discarding a non-empty scratchpad", async () => {
    const confirmSettings: AppSettings = {
      ...settings,
      workspace: {
        ...settings.workspace,
        confirmBeforeClosingDirtyTabs: true,
      },
    };
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];
    let closeTab!: ReturnType<typeof useQueryTabs>["closeTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        confirmSettings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      addTab = r.addTab;
      closeTab = r.closeTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));
    act(() => addTab({ title: "Scratch", query: "select 1;" }));

    mockMessage.mockResolvedValueOnce("Cancel");
    await act(async () => {
      const closed = await closeTab(tabs[0]?.id ?? "");
      expect(closed).toBe(false);
    });

    expect(mockMessage).toHaveBeenCalledWith(
      "Save changes to scratchpad Scratch before closing?",
      expect.objectContaining({ title: "Unsaved changes" }),
    );
    expect(tabs).toHaveLength(1);

    mockMessage.mockResolvedValueOnce("Discard");
    await act(async () => {
      const closed = await closeTab(tabs[0]?.id ?? "");
      expect(closed).toBe(true);
    });

    expect(tabs).toHaveLength(0);

    act(() => root.unmount());
  });

  it("closeTab saves a scratchpad through Save As before closing", async () => {
    const confirmSettings: AppSettings = {
      ...settings,
      workspace: {
        ...settings.workspace,
        confirmBeforeClosingDirtyTabs: true,
      },
    };
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];
    let closeTab!: ReturnType<typeof useQueryTabs>["closeTab"];
    const onFileSaved = vi.fn();

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        "/tmp/project",
        confirmSettings,
        noopToast,
        false,
        { onFileSaved },
      );
      tabs = r.tabs;
      addTab = r.addTab;
      closeTab = r.closeTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));
    act(() => addTab({ title: "Scratch", query: "select 1;" }));

    mockMessage.mockResolvedValueOnce("Save");
    await act(async () => {
      const closed = await closeTab(tabs[0]?.id ?? "");
      expect(closed).toBe(true);
    });

    expect(mockPromptSaveQueryFile).toHaveBeenCalledWith("/tmp/project/Scratch.sql");
    expect(mockWriteQueryFile).toHaveBeenCalledWith(
      "/tmp/project/scratch.sql",
      "select 1;",
    );
    expect(onFileSaved).toHaveBeenCalledWith({
      path: "/tmp/project/scratch.sql",
      name: "scratch.sql",
    });
    expect(onFileSaved.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockWriteQueryFile.mock.invocationCallOrder[0] ?? 0,
    );
    expect(tabs).toHaveLength(0);

    act(() => root.unmount());
  });

  it("uses a JSON default extension when saving a MongoDB scratchpad", async () => {
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];
    let saveActiveTabAs!: ReturnType<typeof useQueryTabs>["saveActiveTabAs"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        "/tmp/project",
        settings,
        noopToast,
        false,
      );
      addTab = r.addTab;
      saveActiveTabAs = r.saveActiveTabAs;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));
    act(() => addTab({ title: "Movie Lookup", databaseKind: "mongodb" }));

    await act(async () => {
      await saveActiveTabAs();
    });

    expect(mockPromptSaveQueryFile).toHaveBeenCalledWith(
      "/tmp/project/Movie Lookup.json",
    );

    act(() => root.unmount());
  });

  it("uses a Cypher default extension when saving a Neo4j scratchpad", async () => {
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];
    let saveActiveTabAs!: ReturnType<typeof useQueryTabs>["saveActiveTabAs"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        "/tmp/project",
        settings,
        noopToast,
        false,
      );
      addTab = r.addTab;
      saveActiveTabAs = r.saveActiveTabAs;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));
    act(() => addTab({ title: "Related Nodes", databaseKind: "neo4j" }));

    await act(async () => {
      await saveActiveTabAs();
    });

    expect(mockPromptSaveQueryFile).toHaveBeenCalledWith(
      "/tmp/project/Related Nodes.cypher",
    );

    act(() => root.unmount());
  });

  it("keeps a SQL default extension when saving a SQL scratchpad with JSON content", async () => {
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];
    let saveActiveTabAs!: ReturnType<typeof useQueryTabs>["saveActiveTabAs"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        "/tmp/project",
        settings,
        noopToast,
        false,
      );
      addTab = r.addTab;
      saveActiveTabAs = r.saveActiveTabAs;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));
    act(() =>
      addTab({
        title: "Orders",
        databaseKind: "postgresql",
        query: '{ "looks": "json" }',
      }),
    );

    await act(async () => {
      await saveActiveTabAs();
    });

    expect(mockPromptSaveQueryFile).toHaveBeenCalledWith("/tmp/project/Orders.sql");

    act(() => root.unmount());
  });

  it("uses a JSON default extension for untyped JSON scratchpad content", async () => {
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];
    let saveActiveTabAs!: ReturnType<typeof useQueryTabs>["saveActiveTabAs"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        "/tmp/project",
        settings,
        noopToast,
        false,
      );
      addTab = r.addTab;
      saveActiveTabAs = r.saveActiveTabAs;
      return null;
    };

    const root = createRoot(container);
    act(() =>
      root.render(createElement(Wrapper)),
    );
    act(() =>
      addTab({
        title: "Untyped Json",
        query: '{ "operation": "find", "filter": {} }',
      }),
    );

    await act(async () => {
      await saveActiveTabAs();
    });

    expect(mockPromptSaveQueryFile).toHaveBeenCalledWith(
      "/tmp/project/Untyped Json.json",
    );

    act(() => root.unmount());
  });

  it("preserves the current path as the Save As default for file tabs", async () => {
    mockReadQueryFile.mockResolvedValueOnce({
      path: "/tmp/project/report.cypher",
      name: "report.cypher",
      query: "MATCH (n) RETURN n",
    });
    let openFile!: ReturnType<typeof useQueryTabs>["openFile"];
    let saveActiveTabAs!: ReturnType<typeof useQueryTabs>["saveActiveTabAs"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        "/tmp/project",
        settings,
        noopToast,
        false,
      );
      openFile = r.openFile;
      saveActiveTabAs = r.saveActiveTabAs;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    await act(async () => {
      await openFile("/tmp/project/report.cypher");
    });
    await act(async () => {
      await saveActiveTabAs();
    });

    expect(mockPromptSaveQueryFile).toHaveBeenCalledWith(
      "/tmp/project/report.cypher",
    );

    act(() => root.unmount());
  });

  it("closeTab closes a blank scratchpad without prompting", async () => {
    const confirmSettings: AppSettings = {
      ...settings,
      workspace: {
        ...settings.workspace,
        confirmBeforeClosingDirtyTabs: true,
      },
    };
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];
    let closeTab!: ReturnType<typeof useQueryTabs>["closeTab"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        confirmSettings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      addTab = r.addTab;
      closeTab = r.closeTab;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));
    act(() => addTab({ title: "Scratch", query: " \n\t " }));

    await act(async () => {
      const closed = await closeTab(tabs[0]?.id ?? "");
      expect(closed).toBe(true);
    });

    expect(mockMessage).not.toHaveBeenCalled();
    expect(tabs).toHaveLength(0);

    act(() => root.unmount());
  });

  it("restoreScratchpadSession populates tabs when hook starts empty", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let activeTabId: string | undefined = undefined;
    let restore!: ReturnType<typeof useQueryTabs>["restoreScratchpadSession"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      activeTabId = r.activeTabId;
      restore = r.restoreScratchpadSession;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    const session: ScratchpadSession = {
      tabs: [
        { id: "t1", title: "Query 1", query: "SELECT 1" },
        { id: "t2", title: "Query 2", query: "SELECT 2" },
      ],
      activeTabId: "t1",
    };

    act(() => restore(session));

    expect(tabs).toHaveLength(2);
    expect(activeTabId).toBe("t1");

    act(() => root.unmount());
  });

  it("scratchpad session save and restore preserves databaseKind", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let addTab!: ReturnType<typeof useQueryTabs>["addTab"];
    let getSession!: ReturnType<typeof useQueryTabs>["getScratchpadSession"];
    let restore!: ReturnType<typeof useQueryTabs>["restoreScratchpadSession"];

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      addTab = r.addTab;
      getSession = r.getScratchpadSession;
      restore = r.restoreScratchpadSession;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab({ databaseKind: "mongodb" }));
    const session = getSession();

    expect(session.tabs[0]).toMatchObject({ databaseKind: "mongodb" });

    act(() => root.unmount());

    const nextRoot = createRoot(container);
    act(() => nextRoot.render(createElement(Wrapper)));
    act(() => restore(session));

    expect(tabs[0]).toMatchObject({ databaseKind: "mongodb" });

    act(() => nextRoot.unmount());
  });

  it("restoreScratchpadSession is a no-op when tabs already exist", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let restore!: (s: ScratchpadSession) => void;

    const Wrapper = () => {
      const r = useQueryTabs(
        NO_CONNECTIONS,
        undefined,
        undefined,
        settings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      restore = r.restoreScratchpadSession;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const existingTabId = activeTabId;

    const session: ScratchpadSession = {
      tabs: [{ id: "restored", title: "Restored", query: "SELECT 1" }],
      activeTabId: "restored",
    };

    act(() => restore(session));

    expect(tabs).toHaveLength(1);
    expect(activeTabId).toBe(existingTabId);

    act(() => root.unmount());
  });

  it("runQuery uses the latest workspace when called from a stale handler", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeTableResult(1));

    let activeTabId: string | undefined = undefined;
    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
      );
      activeTabId = r.activeTabId;
      activeWorkspaceTab = r.activeWorkspaceTab;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    const runQueryCapturedBeforeTabExists = runQuery;

    act(() => addTab());
    const tabId = activeTabId ?? "";

    await act(async () => {
      await runQueryCapturedBeforeTabExists(tabId, "SELECT 1");
    });

    expect(invokeExecuteQuery).toHaveBeenCalledWith(
      postgresConnections[0],
      "SELECT 1",
      activeNewTabSettings.results.rowLimit,
      tabId,
      undefined,
    );
    expect(activeWorkspaceTab?.execution.result).toEqual(makeTableResult(1));
    expect(activeWorkspaceTab?.resultsUi.activeViewId).toBe("result-1");

    act(() => root.unmount());
  });

  it("runQuery blocks a tab with no connection even when an active connection exists", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeTableResult(1));

    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        settings,
        noopToast,
        false,
      );
      activeWorkspaceTab = r.activeWorkspaceTab;
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());

    await act(async () => {
      await runQuery(activeTabId ?? "", "SELECT 1");
    });

    expect(invokeExecuteQuery).not.toHaveBeenCalled();
    expect(activeWorkspaceTab?.execution.error).toBe(
      "Select a connection before running a query.",
    );

    act(() => root.unmount());
  });

  it("runQuery rewrites PostgreSQL DBadger variables before IPC", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeTableResult(1));

    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
        undefined,
        {
          appVariables: [storedVariable("id", 42)],
          projectVariables: [],
          sessionVariables: [],
        },
      );
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabId, "SELECT * FROM users WHERE id = :id OR parent_id = :id");
    });

    expect(invokeExecuteQuery).toHaveBeenCalledWith(
      postgresConnections[0],
      "SELECT * FROM users WHERE id = $1 OR parent_id = $1",
      settings.results.rowLimit,
      tabId,
      {
        positional: [{ type: "integer", value: 42 }],
      },
    );

    act(() => root.unmount());
  });

  it("runQuery rewrites SQLite DBadger variables before IPC", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeTableResult(1));

    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        sqliteConnections,
        "sqlite-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
        undefined,
        {
          appVariables: [storedVariable("id", 42)],
          projectVariables: [],
          sessionVariables: [],
        },
      );
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabId, "SELECT * FROM users WHERE id = :id OR parent_id = :id");
    });

    expect(invokeExecuteQuery).toHaveBeenCalledWith(
      sqliteConnections[0],
      "SELECT * FROM users WHERE id = ?1 OR parent_id = ?1",
      settings.results.rowLimit,
      tabId,
      {
        positional: [{ type: "integer", value: 42 }],
      },
    );

    act(() => root.unmount());
  });

  it("runQuery blocks missing PostgreSQL DBadger variables before IPC", async () => {
    const onMissingParameters = vi.fn();
    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
        undefined,
        {
          appVariables: [],
          projectVariables: [],
          sessionVariables: [],
          onMissingParameters,
        },
      );
      activeWorkspaceTab = r.activeWorkspaceTab;
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());

    await act(async () => {
      await runQuery(activeTabId ?? "", "SELECT * FROM users WHERE id = :id");
    });

    expect(invokeExecuteQuery).not.toHaveBeenCalled();
    expect(onMissingParameters).toHaveBeenCalledTimes(1);
    expect(activeWorkspaceTab?.execution.error).toBe("Missing query parameters: id");

    act(() => root.unmount());
  });

  it("runQuery rewrites Azure SQL DBadger variables before IPC", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeTableResult(1));

    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        azureSqlConnections,
        "azure-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
        undefined,
        {
          appVariables: [storedVariable("id", 42)],
          projectVariables: [],
          sessionVariables: [],
        },
      );
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabId, "SELECT * FROM T WHERE id = @id OR parent_id = @id");
    });

    expect(invokeExecuteQuery).toHaveBeenCalledWith(
      azureSqlConnections[0],
      "SELECT * FROM T WHERE id = @P1 OR parent_id = @P1",
      settings.results.rowLimit,
      tabId,
      {
        positional: [{ type: "integer", value: 42 }],
      },
    );

    act(() => root.unmount());
  });

  it("runQuery leaves Azure SQL query-declared variables unchanged", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeTableResult(1));

    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        azureSqlConnections,
        "azure-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
        undefined,
        {
          appVariables: [storedVariable("id", 42)],
          projectVariables: [],
          sessionVariables: [],
        },
      );
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";
    const query = "DECLARE @id int = 1; SELECT @id";

    await act(async () => {
      await runQuery(tabId, query);
    });

    expect(invokeExecuteQuery).toHaveBeenCalledWith(
      azureSqlConnections[0],
      query,
      settings.results.rowLimit,
      tabId,
      undefined,
    );

    act(() => root.unmount());
  });

  it("runQuery blocks missing Azure SQL DBadger variables before IPC", async () => {
    const onMissingParameters = vi.fn();
    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        azureSqlConnections,
        "azure-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
        undefined,
        {
          appVariables: [],
          projectVariables: [],
          sessionVariables: [],
          onMissingParameters,
        },
      );
      activeWorkspaceTab = r.activeWorkspaceTab;
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());

    await act(async () => {
      await runQuery(activeTabId ?? "", "SELECT * FROM T WHERE id = @id");
    });

    expect(invokeExecuteQuery).not.toHaveBeenCalled();
    expect(onMissingParameters).toHaveBeenCalledTimes(1);
    expect(activeWorkspaceTab?.execution.error).toBe("Missing query parameters: id");

    act(() => root.unmount());
  });

  it("runQuery sets result on success and clears running state", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeResult());

    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let isActiveTabRunning = false;
    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
      );
      activeWorkspaceTab = r.activeWorkspaceTab;
      isActiveTabRunning = r.isActiveTabRunning;
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabId, "SELECT 1");
    });

    expect(isActiveTabRunning).toBe(false);
    expect(activeWorkspaceTab?.execution.result).toEqual(makeResult());
    expect(activeWorkspaceTab?.execution.error).toBeUndefined();

    act(() => root.unmount());
  });

  it("records query history snapshot on success", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeTableResult(1));
    const onQueryHistoryEntry = vi.fn<(entry: QueryHistoryEntry) => void>();

    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
        { onQueryHistoryEntry },
      );
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabId, "SELECT 1");
    });

    expect(onQueryHistoryEntry).toHaveBeenCalledTimes(1);
    expect(onQueryHistoryEntry.mock.calls[0]?.[0]).toMatchObject({
      connectionId: "conn-1",
      connectionName: "Test DB",
      connectionKind: "postgresql",
      durationMs: 1,
      resultSetCount: 1,
      rowCounts: [1],
      status: "success",
      query: "SELECT 1",
    });
    expect(onQueryHistoryEntry.mock.calls[0]?.[0]).toHaveProperty("result");

    act(() => root.unmount());
  });

  it("does not record query history when disabled", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeTableResult(1));
    const onQueryHistoryEntry = vi.fn();

    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        {
          ...activeNewTabSettings,
          queryHistory: {
            ...activeNewTabSettings.queryHistory,
            enabled: false,
          },
        },
        noopToast,
        false,
        { onQueryHistoryEntry },
      );
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    await act(async () => {
      await runQuery(activeTabId ?? "", "SELECT 1");
    });

    expect(onQueryHistoryEntry).not.toHaveBeenCalled();

    act(() => root.unmount());
  });

  it("runQuery sets tab execution error on failure", async () => {
    vi.mocked(invokeExecuteQuery).mockRejectedValue(
      new Error("connection refused"),
    );
    const onQueryHistoryEntry = vi.fn<(entry: QueryHistoryEntry) => void>();

    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let isActiveTabRunning = false;
    let activeTabId: string | undefined = undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
        { onQueryHistoryEntry },
      );
      activeWorkspaceTab = r.activeWorkspaceTab;
      isActiveTabRunning = r.isActiveTabRunning;
      activeTabId = r.activeTabId;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabId, "INVALID SQL");
    });

    expect(isActiveTabRunning).toBe(false);
    expect(activeWorkspaceTab?.execution.error).toBe("connection refused");
    expect(activeWorkspaceTab?.execution.result).toBeUndefined();
    expect(onQueryHistoryEntry).toHaveBeenCalledTimes(1);
    expect(onQueryHistoryEntry.mock.calls[0]?.[0]).toMatchObject({
      connectionId: "conn-1",
      resultSetCount: 0,
      rowCounts: [],
      status: "failure",
      query: "INVALID SQL",
      errorMessage: "connection refused",
    });

    act(() => root.unmount());
  });

  it("stores query results under the tab that initiated execution", async () => {
    vi.mocked(invokeExecuteQuery)
      .mockResolvedValueOnce(makeTableResult(1))
      .mockResolvedValueOnce(makeTableResult(4));

    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let activeTabId: string | undefined = undefined;
    let workspaceTabs: QueryWorkspaceTab[] = [];
    let addTab!: () => void;
    let setActiveTabId!: (tabId: string) => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
      );
      tabs = r.tabs;
      activeTabId = r.activeTabId;
      workspaceTabs = r.workspaceTabs;
      addTab = r.addTab;
      setActiveTabId = r.setActiveTabId;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabAId = activeTabId ?? "";
    act(() => addTab());
    const tabBId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabBId, "select 1, 2, 3");
    });

    act(() => setActiveTabId(tabAId));

    await act(async () => {
      await runQuery(tabAId, "select 4, 5, 6");
    });

    act(() => setActiveTabId(tabBId));

    expect(tabs.map((tab) => tab.id)).toEqual([tabAId, tabBId]);
    expect(activeTabId).toBe(tabBId);
    expect(
      workspaceTabs.find((entry) => entry.tab.id === tabBId)?.execution.result,
    ).toEqual(makeTableResult(1));
    expect(
      workspaceTabs.find((entry) => entry.tab.id === tabAId)?.execution.result,
    ).toEqual(makeTableResult(4));

    act(() => root.unmount());
  });

  it("stores concurrent query results under their originating tabs", async () => {
    const tabAExecution = deferred<QueryExecutionResult>();
    const tabBExecution = deferred<QueryExecutionResult>();
    vi.mocked(invokeExecuteQuery)
      .mockReturnValueOnce(tabAExecution.promise)
      .mockReturnValueOnce(tabBExecution.promise);

    let activeTabId: string | undefined = undefined;
    let workspaceTabs: QueryWorkspaceTab[] = [];
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
      );
      activeTabId = r.activeTabId;
      workspaceTabs = r.workspaceTabs;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabAId = activeTabId ?? "";
    act(() => addTab());
    const tabBId = activeTabId ?? "";

    let runA!: Promise<void>;
    let runB!: Promise<void>;
    act(() => {
      runA = runQuery(tabAId, "select 1");
      runB = runQuery(tabBId, "select 2");
    });

    await act(async () => {
      tabBExecution.resolve(makeTableResult(2));
      await runB;
    });

    expect(
      workspaceTabs.find((entry) => entry.tab.id === tabBId)?.execution.result,
    ).toEqual(makeTableResult(2));
    expect(
      workspaceTabs.find((entry) => entry.tab.id === tabAId)?.execution.status,
    ).toBe("running");

    await act(async () => {
      tabAExecution.resolve(makeTableResult(1));
      await runA;
    });

    expect(
      workspaceTabs.find((entry) => entry.tab.id === tabAId)?.execution.result,
    ).toEqual(makeTableResult(1));
    expect(
      workspaceTabs.find((entry) => entry.tab.id === tabBId)?.execution.result,
    ).toEqual(makeTableResult(2));

    act(() => root.unmount());
  });

  it("ignores stale completions from older runs in the same tab", async () => {
    const firstExecution = deferred<QueryExecutionResult>();
    const secondExecution = deferred<QueryExecutionResult>();
    vi.mocked(invokeExecuteQuery)
      .mockReturnValueOnce(firstExecution.promise)
      .mockReturnValueOnce(secondExecution.promise);

    let activeTabId: string | undefined = undefined;
    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
      );
      activeTabId = r.activeTabId;
      activeWorkspaceTab = r.activeWorkspaceTab;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";

    let firstRun!: Promise<void>;
    let secondRun!: Promise<void>;
    act(() => {
      firstRun = runQuery(tabId, "select 1");
      secondRun = runQuery(tabId, "select 2");
    });

    await act(async () => {
      secondExecution.resolve(makeTableResult(2));
      await secondRun;
    });

    expect(activeWorkspaceTab?.execution.result).toEqual(makeTableResult(2));

    await act(async () => {
      firstExecution.resolve(makeTableResult(1));
      await firstRun;
    });

    expect(activeWorkspaceTab?.execution.result).toEqual(makeTableResult(2));

    act(() => root.unmount());
  });

  it("assigns a new result render key for each completed run", async () => {
    vi.mocked(invokeExecuteQuery)
      .mockResolvedValueOnce(makeTableResult(1))
      .mockResolvedValueOnce(makeTableResult(2));

    let activeTabId: string | undefined = undefined;
    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let addTab!: () => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
      );
      activeTabId = r.activeTabId;
      activeWorkspaceTab = r.activeWorkspaceTab;
      addTab = r.addTab;
      runQuery = r.runQuery;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabId, "select 1");
    });
    const firstResultKey = activeWorkspaceTab?.execution.resultKey;

    await act(async () => {
      await runQuery(tabId, "select 2");
    });

    expect(firstResultKey).toBeTruthy();
    expect(activeWorkspaceTab?.execution.resultKey).toBeTruthy();
    expect(activeWorkspaceTab?.execution.resultKey).not.toBe(firstResultKey);

    act(() => root.unmount());
  });

  it("preserves result UI state per tab while switching tabs", async () => {
    vi.mocked(invokeExecuteQuery)
      .mockResolvedValueOnce(makeMultiResult())
      .mockResolvedValueOnce(makeMultiResult());

    let activeTabId: string | undefined = undefined;
    let activeWorkspaceTab: QueryWorkspaceTab | undefined;
    let addTab!: () => void;
    let setActiveTabId!: (tabId: string) => void;
    let runQuery!: (tabId: string, q: string) => Promise<void>;
    let updateTabResultsUi!: ReturnType<typeof useQueryTabs>["updateTabResultsUi"];

    const Wrapper = () => {
      const r = useQueryTabs(
        postgresConnections,
        "conn-1",
        undefined,
        activeNewTabSettings,
        noopToast,
        false,
      );
      activeTabId = r.activeTabId;
      activeWorkspaceTab = r.activeWorkspaceTab;
      addTab = r.addTab;
      setActiveTabId = r.setActiveTabId;
      runQuery = r.runQuery;
      updateTabResultsUi = r.updateTabResultsUi;
      return null;
    };

    const root = createRoot(container);
    act(() => root.render(createElement(Wrapper)));

    act(() => addTab());
    const tabAId = activeTabId ?? "";
    act(() => addTab());
    const tabBId = activeTabId ?? "";

    await act(async () => {
      await runQuery(tabAId, "select 1");
      await runQuery(tabBId, "select 2");
    });

    act(() => {
      updateTabResultsUi(tabAId, (current) => ({
        ...current,
        activeViewId: "logs",
        labelOverrides: { "result-1": "A result" },
      }));
      updateTabResultsUi(tabBId, (current) => ({
        ...current,
        activeViewId: "result-2",
        selectedFormats: { "result-2": "json" },
      }));
    });

    act(() => setActiveTabId(tabAId));
    expect(activeWorkspaceTab?.resultsUi.activeViewId).toBe("logs");
    expect(activeWorkspaceTab?.resultsUi.labelOverrides["result-1"]).toBe(
      "A result",
    );

    act(() => setActiveTabId(tabBId));
    expect(activeWorkspaceTab?.resultsUi.activeViewId).toBe("result-2");
    expect(activeWorkspaceTab?.resultsUi.selectedFormats["result-2"]).toBe(
      "json",
    );

    act(() => root.unmount());
  });
});
