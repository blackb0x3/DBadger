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

import { invokeExecuteQuery } from "../lib/ipc";
import { useQueryTabs } from "../hooks/useQueryTabs";
import type {
  AppSettings,
  ConnectionConfig,
  QueryExecutionResult,
  QueryResultState,
  ScratchpadSession,
} from "../types";

// ---------------------------------------------------------------------------
// Fixtures — defined at module scope so references are stable across renders
// ---------------------------------------------------------------------------

const settings: AppSettings = {
  workspace: {
    tabSwitchingMode: "cycle",
    scratchpadSession: { tabs: [], activeTabId: undefined },
    restoreSessionOnLaunch: false,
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
      openIds: [],
    },
    toolWindowDefaults: {
      projectFiles: { openOnStartup: false, defaultSide: "left" },
      databaseSchemas: { openOnStartup: false, defaultSide: "left" },
      searchResults: { openOnStartup: false, defaultSide: "left" },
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
    expandedPaths: [],
  },
  recentFiles: [],
  recentProjects: [],
  activeProjectRootPath: undefined,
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

const noopToast = vi.fn();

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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useQueryTabs", () => {
  let container: HTMLElement;

  beforeEach(() => {
    vi.clearAllMocks();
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

    act(() => root.unmount());
  });

  it("closeTab removes the tab and clears its result/error entries", async () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let resultsByTab: Record<string, QueryResultState | undefined> = {};
    let errorsByTab: Record<string, string | undefined> = {};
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
      resultsByTab = r.resultsByTab;
      errorsByTab = r.errorsByTab;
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
    expect(resultsByTab[tabId]).toBeUndefined();
    expect(errorsByTab[tabId]).toBeUndefined();

    act(() => root.unmount());
  });

  it("restoreScratchpadSession populates tabs when hook starts empty", () => {
    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let activeTabId: string | undefined = undefined;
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

  it("runQuery sets result on success and clears running state", async () => {
    vi.mocked(invokeExecuteQuery).mockResolvedValue(makeResult());

    let resultsByTab: Record<string, QueryResultState | undefined> = {};
    let errorsByTab: Record<string, string | undefined> = {};
    let runningTabIds: Set<string> = new Set();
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
      resultsByTab = r.resultsByTab;
      errorsByTab = r.errorsByTab;
      runningTabIds = r.runningTabIds;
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

    expect(runningTabIds.has(tabId)).toBe(false);
    expect(resultsByTab[tabId]).toBeDefined();
    expect(errorsByTab[tabId]).toBeUndefined();

    act(() => root.unmount());
  });

  it("runQuery sets errorsByTab on failure", async () => {
    vi.mocked(invokeExecuteQuery).mockRejectedValue(
      new Error("connection refused"),
    );

    let errorsByTab: Record<string, string | undefined> = {};
    let runningTabIds: Set<string> = new Set();
    let resultsByTab: Record<string, QueryResultState | undefined> = {};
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
      errorsByTab = r.errorsByTab;
      runningTabIds = r.runningTabIds;
      resultsByTab = r.resultsByTab;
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

    expect(runningTabIds.has(tabId)).toBe(false);
    expect(errorsByTab[tabId]).toBe("connection refused");
    expect(resultsByTab[tabId]).toBeUndefined();

    act(() => root.unmount());
  });

  it("stores query results under the tab that initiated execution", async () => {
    vi.mocked(invokeExecuteQuery)
      .mockResolvedValueOnce(makeTableResult(1))
      .mockResolvedValueOnce(makeTableResult(4));

    let tabs: ReturnType<typeof useQueryTabs>["tabs"] = [];
    let activeTabId: string | undefined = undefined;
    let resultsByTab: Record<string, QueryResultState | undefined> = {};
    let addTab!: () => void;
    let setActiveTabId!: (tabId: string) => void;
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
      tabs = r.tabs;
      activeTabId = r.activeTabId;
      resultsByTab = r.resultsByTab;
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
    expect(resultsByTab[tabBId]?.execution).toEqual(makeTableResult(1));
    expect(resultsByTab[tabAId]?.execution).toEqual(makeTableResult(4));

    act(() => root.unmount());
  });
});
