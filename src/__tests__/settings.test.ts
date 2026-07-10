import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppConfig: 1 },
  exists: vi.fn(),
  mkdir: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

import { exists, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { save } from "@tauri-apps/plugin-dialog";
import {
  DEFAULT_APP_SETTINGS,
  exportAppSettings,
  loadAppSettings,
  makeResetAppSettings,
  recordRecentFile,
  recordRecentProject,
  saveAppSettings,
  saveAppSnippetsStore,
  saveAppVariablesStore,
  saveLayoutState,
  savePreferencesSettings,
  saveQueryHistoryStore,
  saveSessionState,
} from "../lib/settings";
import {
  resetLoggerForTests,
  setLoggerSink,
  type LogEntry,
} from "../lib/logger";
import type { QuerySnippet, StoredVariable } from "../types";

const mockExists = vi.mocked(exists);
const mockReadTextFile = vi.mocked(readTextFile);
const mockWriteTextFile = vi.mocked(writeTextFile);
const mockSave = vi.mocked(save);

const SETTINGS_FILE = "dbadger/settings.json";
const SESSION_FILE = "dbadger/session.json";
const LAYOUT_FILE = "dbadger/layout.json";
const QUERY_HISTORY_FILE = "dbadger/query-history.json";
const SNIPPETS_FILE = "dbadger/snippets.json";
const VARIABLES_FILE = "dbadger/variables.json";

describe("loadAppSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLoggerForTests();
  });

  it("writes split-store defaults when settings do not exist", async () => {
    mockExists.mockResolvedValue(false);

    const result = await loadAppSettings();

    expect(result).toEqual(DEFAULT_APP_SETTINGS);
    expect(writtenPaths()).toEqual([
      SETTINGS_FILE,
      SESSION_FILE,
      LAYOUT_FILE,
      QUERY_HISTORY_FILE,
      SNIPPETS_FILE,
      VARIABLES_FILE,
    ]);
  });

  it("loads the current split-store shape", async () => {
    const snippet = makeSnippet("snippet-1");
    const variable = makeVariable("variable-1");
    mockStores({
      [SETTINGS_FILE]: {
        version: "1.0.0",
        settings: {
          workspace: {
            tabSwitchingMode: "lastViewed",
            restoreProjectOnLaunch: false,
            restoreScratchpadOnLaunch: false,
            confirmBeforeClosingDirtyTabs: false,
            confirmBeforeClosingWindow: false,
            rememberActiveConnection: true,
            defaultNewTabConnectionMode: "none",
          },
          editor: {
            wordWrap: "on",
            lineNumbers: false,
            renderWhitespace: "all",
            scrollBeyondLastLine: true,
            tabSize: 2,
            insertSpaces: false,
            fontSize: 16,
            lineHeight: 26,
            minimap: true,
            fontLigatures: false,
          },
          diagnostics: {
            debugConsoleLogging: true,
          },
          queryHistory: {
            enabled: true,
            recordQueryText: true,
            recordResultSnapshots: true,
            snapshotRowLimit: 25,
            recordFailedQueries: false,
            maxEntries: 50,
            maxAgeDays: 7,
          },
        },
      },
      [SESSION_FILE]: {
        version: 1,
        workspace: {
          scratchpadSession: {
            tabs: [
              {
                id: "scratch-1",
                title: "Scratch",
                query: "select 1;",
              },
            ],
            activeTabId: "scratch-1",
          },
          activeConnectionId: "connection-1",
        },
        project: {
          expandedPaths: ["/tmp/project/queries"],
        },
        recentFiles: [
          {
            path: "/tmp/project/query.sql",
            name: "query.sql",
            lastOpenedAt: "2026-07-01T00:00:00.000Z",
          },
        ],
        recentProjects: [
          {
            path: "/tmp/project",
            name: "project",
            lastOpenedAt: "2026-07-01T00:00:00.000Z",
          },
        ],
        activeProjectRootPath: "/tmp/project",
      },
      [LAYOUT_FILE]: {
        version: 1,
        layout: {
          toolWindows: {
            ...DEFAULT_APP_SETTINGS.layout.toolWindows,
            leftDock: {
              ...DEFAULT_APP_SETTINGS.layout.toolWindows.leftDock,
              width: 420,
            },
          },
        },
      },
      [QUERY_HISTORY_FILE]: {
        version: 1,
        entries: [
          {
            id: "history-1",
            connectionId: "connection-1",
            connectionName: "Local",
            connectionKind: "postgresql",
            query: "select 1;",
            executedAt: new Date().toISOString(),
            status: "success",
            durationMs: 5,
            resultSetCount: 1,
            rowCounts: [1],
            result: {
              executionTimeMs: 5,
              logs: [],
              resultSets: [
                {
                  id: "result-1",
                  label: "Result 1",
                  result: {
                    kind: "table",
                    columns: [],
                    rows: [],
                    rowCount: 1,
                  },
                },
              ],
            },
          },
        ],
      },
      [SNIPPETS_FILE]: {
        version: 1,
        snippets: [snippet],
      },
      [VARIABLES_FILE]: {
        version: 1,
        variables: [variable],
      },
    });

    const result = await loadAppSettings();

    expect(result.workspace.tabSwitchingMode).toBe("lastViewed");
    expect(result.workspace.scratchpadSession.tabs).toHaveLength(1);
    expect(result.workspace.activeConnectionId).toBe("connection-1");
    expect(result.editor.wordWrap).toBe("on");
    expect(result.diagnostics.debugConsoleLogging).toBe(true);
    expect(result.project.expandedPaths).toEqual(["/tmp/project/queries"]);
    expect(result.recentFiles).toHaveLength(1);
    expect(result.recentProjects).toHaveLength(1);
    expect(result.activeProjectRootPath).toBe("/tmp/project");
    expect(result.layout.toolWindows.leftDock.width).toBe(420);
    expect(result.queryHistory.entries).toHaveLength(1);
    expect(result.snippets.app).toEqual([snippet]);
    expect(result.variables.app).toEqual([variable]);
    expect(writtenPaths()).toEqual([]);
  });

  it("uses defaults for missing optional stores", async () => {
    mockStores({
      [SETTINGS_FILE]: {
        version: "1.0.0",
        settings: {
          editor: {
            wordWrap: "on",
          },
        },
      },
    });

    const result = await loadAppSettings();

    expect(result.editor.wordWrap).toBe("on");
    expect(result.workspace.scratchpadSession.tabs).toEqual([]);
    expect(result.layout.toolWindows).toEqual(DEFAULT_APP_SETTINGS.layout.toolWindows);
    expect(result.queryHistory.entries).toEqual([]);
    expect(result.snippets.app).toEqual([]);
    expect(result.variables.app).toEqual([]);
    expect(writtenPaths()).toEqual([]);
  });

  it("does not rewrite current readable settings during load", async () => {
    mockStores({
      [SETTINGS_FILE]: {
        version: "1.0.0",
        settings: {
          editor: {
            wordWrap: "on",
          },
        },
      },
    });

    const result = await loadAppSettings();

    expect(result.editor.wordWrap).toBe("on");
    expect(writtenPaths()).toEqual([]);
  });

  it("rewrites all split stores after loading an older same-major schema", async () => {
    const logEntries: LogEntry[] = [];
    setLoggerSink((entry) => logEntries.push(entry));
    mockStores({
      [SETTINGS_FILE]: {
        version: "0.9.0",
        settings: {
          editor: {
            wordWrap: "on",
          },
          diagnostics: {
            debugConsoleLogging: true,
          },
        },
      },
    });

    const result = await loadAppSettings();

    expect(result.editor.wordWrap).toBe("on");
    expect(result.diagnostics.debugConsoleLogging).toBe(true);
    expect(writtenPaths()).toEqual([
      SETTINGS_FILE,
      SESSION_FILE,
      LAYOUT_FILE,
      QUERY_HISTORY_FILE,
      SNIPPETS_FILE,
      VARIABLES_FILE,
    ]);
    expect((writtenJson(SETTINGS_FILE) as { version: string }).version).toBe("1.0.0");
    expect(logEntries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: "settings.migration.start",
          payload: expect.objectContaining({
            fromVersion: "0.9.0",
            toVersion: "1.0.0",
          }),
        }),
        expect.objectContaining({
          event: "settings.migration.success",
          payload: expect.objectContaining({
            fromVersion: "0.9.0",
            toVersion: "1.0.0",
          }),
        }),
      ]),
    );
  });

  it("returns defaults when settings is not the current schema", async () => {
    mockStores({
      [SETTINGS_FILE]: {
        version: 12,
        settings: {
          editor: {
            wordWrap: "on",
          },
        },
      },
    });

    const result = await loadAppSettings();

    expect(result.editor.wordWrap).toBe(DEFAULT_APP_SETTINGS.editor.wordWrap);
  });

  it("throws when JSON is corrupt", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue("{bad-json");

    await expect(loadAppSettings()).rejects.toBeInstanceOf(SyntaxError);
  });

  it("throws when settings schema is from a newer unsupported major version", async () => {
    mockStores({
      [SETTINGS_FILE]: {
        version: "2.0.0",
        settings: {
          editor: {
            wordWrap: "on",
          },
        },
      },
    });

    await expect(loadAppSettings()).rejects.toThrow(
      "Settings schema 2.0.0 is newer than this DBadger build can read.",
    );
    expect(writtenPaths()).toEqual([]);
  });
});

describe("split-store persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLoggerForTests();
  });

  it("writes all split stores during aggregate saves", async () => {
    await saveAppSettings(DEFAULT_APP_SETTINGS);

    expect(writtenPaths()).toEqual([
      SETTINGS_FILE,
      SESSION_FILE,
      LAYOUT_FILE,
      QUERY_HISTORY_FILE,
      SNIPPETS_FILE,
      VARIABLES_FILE,
    ]);
  });

  it("writes only preferences for preference saves", async () => {
    await savePreferencesSettings({
      ...DEFAULT_APP_SETTINGS,
      diagnostics: {
        debugConsoleLogging: true,
      },
    });

    expect(writtenPaths()).toEqual([SETTINGS_FILE]);
    const payload = writtenJson(SETTINGS_FILE) as {
      version: string;
      settings: { diagnostics?: { debugConsoleLogging?: boolean } };
    };
    expect(payload.version).toBe("1.0.0");
    expect(payload.settings.diagnostics?.debugConsoleLogging).toBe(true);
  });

  it("writes only session state for session saves", async () => {
    await saveSessionState({
      ...DEFAULT_APP_SETTINGS,
      activeProjectRootPath: "/tmp/project",
      recentFiles: [
        {
          path: "/tmp/project/query.sql",
          name: "query.sql",
          lastOpenedAt: "2026-07-01T00:00:00.000Z",
        },
      ],
    });

    expect(writtenPaths()).toEqual([SESSION_FILE]);
    const payload = writtenJson(SESSION_FILE) as {
      activeProjectRootPath?: string;
      recentFiles: unknown[];
    };
    expect(payload.activeProjectRootPath).toBe("/tmp/project");
    expect(payload.recentFiles).toHaveLength(1);
  });

  it("writes only layout state for layout saves", async () => {
    await saveLayoutState({
      ...DEFAULT_APP_SETTINGS,
      layout: {
        ...DEFAULT_APP_SETTINGS.layout,
        toolWindows: {
          ...DEFAULT_APP_SETTINGS.layout.toolWindows,
          leftDock: {
            ...DEFAULT_APP_SETTINGS.layout.toolWindows.leftDock,
            width: 444,
          },
        },
      },
    });

    expect(writtenPaths()).toEqual([LAYOUT_FILE]);
    const payload = writtenJson(LAYOUT_FILE) as {
      layout: { toolWindows: { leftDock: { width?: number } } };
    };
    expect(payload.layout.toolWindows.leftDock.width).toBe(444);
  });

  it("writes only query-history entries for query-history saves", async () => {
    await saveQueryHistoryStore({
      ...DEFAULT_APP_SETTINGS,
      queryHistory: {
        ...DEFAULT_APP_SETTINGS.queryHistory,
        entries: [
          {
            id: "history-1",
            connectionId: "connection-1",
            connectionName: "Local",
            connectionKind: "postgresql",
            query: "select 1;",
            executedAt: "2026-07-01T00:00:00.000Z",
            status: "success",
            durationMs: 5,
            resultSetCount: 1,
            rowCounts: [1],
            result: {
              executionTimeMs: 5,
              logs: [],
              resultSets: [
                {
                  id: "result-1",
                  label: "Result 1",
                  result: {
                    kind: "table",
                    columns: [],
                    rows: [],
                    rowCount: 1,
                  },
                },
              ],
            },
          },
        ],
      },
    });

    expect(writtenPaths()).toEqual([QUERY_HISTORY_FILE]);
    const payload = writtenJson(QUERY_HISTORY_FILE) as { entries: unknown[] };
    expect(payload.entries).toHaveLength(1);
  });

  it("writes only app snippets for snippet saves", async () => {
    const snippet = makeSnippet("snippet-1");

    await saveAppSnippetsStore({
      ...DEFAULT_APP_SETTINGS,
      snippets: {
        app: [snippet],
      },
    });

    expect(writtenPaths()).toEqual([SNIPPETS_FILE]);
    const payload = writtenJson(SNIPPETS_FILE) as { snippets: QuerySnippet[] };
    expect(payload.snippets).toEqual([snippet]);
  });

  it("writes only app variables for variable saves", async () => {
    const variable = makeVariable("variable-1");

    await saveAppVariablesStore({
      ...DEFAULT_APP_SETTINGS,
      variables: {
        app: [variable],
      },
    });

    expect(writtenPaths()).toEqual([VARIABLES_FILE]);
    const payload = writtenJson(VARIABLES_FILE) as { variables: StoredVariable[] };
    expect(payload.variables).toEqual([variable]);
  });

  it("logs a save reason during reasoned domain saves", async () => {
    const logEntries: LogEntry[] = [];
    setLoggerSink((entry) => logEntries.push(entry));

    await saveQueryHistoryStore(DEFAULT_APP_SETTINGS, { reason: "queryHistory" });

    expect(logEntries).toEqual([
      expect.objectContaining({
        event: "settings.save.start",
        payload: expect.objectContaining({
          reason: "queryHistory",
          store: "queryHistory",
        }),
      }),
      expect.objectContaining({
        event: "settings.save.success",
        payload: expect.objectContaining({
          reason: "queryHistory",
          store: "queryHistory",
        }),
      }),
    ]);
  });

  it("writes semver preferences during settings export", async () => {
    mockSave.mockResolvedValue("/tmp/dbadger-settings.json");

    await exportAppSettings(DEFAULT_APP_SETTINGS);

    const lastCall =
      mockWriteTextFile.mock.calls[mockWriteTextFile.mock.calls.length - 1];
    const payload = JSON.parse(
      lastCall?.[1] as string,
    ) as { preferences: { version: string } };
    expect(payload.preferences.version).toBe("1.0.0");
  });
});

describe("makeResetAppSettings", () => {
  it("preserves session context while resetting user preferences", () => {
    expect(
      makeResetAppSettings({
        ...DEFAULT_APP_SETTINGS,
        workspace: {
          ...DEFAULT_APP_SETTINGS.workspace,
          activeConnectionId: "connection-1",
          tabSwitchingMode: "lastViewed",
        },
        project: {
          ...DEFAULT_APP_SETTINGS.project,
          expandedPaths: ["/tmp/project/queries"],
          findReplaceAutoRefresh: false,
        },
        recentFiles: [
          {
            path: "/tmp/project/query.sql",
            name: "query.sql",
            lastOpenedAt: "2026-07-01T00:00:00.000Z",
          },
        ],
        activeProjectRootPath: "/tmp/project",
      }),
    ).toMatchObject({
      workspace: {
        tabSwitchingMode: DEFAULT_APP_SETTINGS.workspace.tabSwitchingMode,
        activeConnectionId: "connection-1",
      },
      project: {
        findReplaceAutoRefresh: DEFAULT_APP_SETTINGS.project.findReplaceAutoRefresh,
        expandedPaths: ["/tmp/project/queries"],
      },
      recentFiles: [
        {
          path: "/tmp/project/query.sql",
        },
      ],
      activeProjectRootPath: "/tmp/project",
    });
  });
});

describe("recent entries", () => {
  it("deduplicates and reorders recent files by recency", () => {
    const result = recordRecentFile({
      ...DEFAULT_APP_SETTINGS,
      recentFiles: [
        {
          path: "/tmp/a.sql",
          name: "a.sql",
          lastOpenedAt: "2026-07-01T00:00:00.000Z",
        },
        {
          path: "/tmp/b.sql",
          name: "b.sql",
          lastOpenedAt: "2026-07-02T00:00:00.000Z",
        },
      ],
    }, {
      path: "/tmp/a.sql",
      name: "a.sql",
      lastOpenedAt: "2026-07-03T00:00:00.000Z",
    });

    expect(result.recentFiles.map((entry) => entry.path)).toEqual([
      "/tmp/a.sql",
      "/tmp/b.sql",
    ]);
    expect(result.recentFiles[0]?.lastOpenedAt).toBe("2026-07-03T00:00:00.000Z");
  });

  it("limits recent projects to ten entries", () => {
    const settings = Array.from({ length: 12 }, (_, index) => index).reduce(
      (current, index) => recordRecentProject(current, {
        path: `/tmp/project-${index}`,
        name: `project-${index}`,
        lastOpenedAt: `2026-07-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`,
      }),
      DEFAULT_APP_SETTINGS,
    );

    expect(settings.recentProjects).toHaveLength(10);
    expect(settings.recentProjects[0]?.path).toBe("/tmp/project-11");
    expect(settings.recentProjects[settings.recentProjects.length - 1]?.path).toBe(
      "/tmp/project-2",
    );
  });
});

function mockStores(stores: Record<string, unknown>) {
  mockExists.mockImplementation(async (path) => String(path) in stores);
  mockReadTextFile.mockImplementation(async (path) => {
    const value = stores[String(path)];
    if (value === undefined) {
      throw new Error(`Unexpected read for ${String(path)}`);
    }
    return JSON.stringify(value);
  });
}

function writtenPaths() {
  return mockWriteTextFile.mock.calls.map((call) => call[0]);
}

function writtenJson(path: string): unknown {
  const call = mockWriteTextFile.mock.calls.find((entry) => entry[0] === path);
  if (!call) {
    throw new Error(`No write for ${path}`);
  }
  return JSON.parse(call[1] as string) as unknown;
}

function makeSnippet(id: string): QuerySnippet {
  return {
    id,
    name: "List users",
    databaseKinds: ["postgresql"],
    query: "SELECT * FROM users;",
    tags: ["admin"],
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
  };
}

function makeVariable(id: string): StoredVariable {
  return {
    id,
    name: "tenant_id",
    scope: "app",
    type: "string",
    isSecret: false,
    value: "tenant-1",
    updatedAt: "2026-07-01T00:00:00.000Z",
  };
}
