import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppConfig: 1 },
  exists: vi.fn(),
  mkdir: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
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
} from "../lib/settings";
import {
  resetLoggerForTests,
  setLoggerSink,
  type LogEntry,
} from "../lib/logger";

const mockExists = vi.mocked(exists);
const mockReadTextFile = vi.mocked(readTextFile);
const mockWriteTextFile = vi.mocked(writeTextFile);
const mockSave = vi.mocked(save);

describe("loadAppSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns defaults when file does not exist", async () => {
    mockExists.mockResolvedValue(false);

    const result = await loadAppSettings();

    expect(result).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("parses version 4 dock widths directly", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 4,
        settings: {
          layout: {
            toolWindows: {
              leftDock: {
                activeId: "databaseSchemas",
                order: ["projectFiles", "databaseSchemas"],
                width: 456,
              },
              rightDock: {
                order: ["searchResults"],
              },
              openIds: ["databaseSchemas"],
            },
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.layout.toolWindows.leftDock.width).toBe(456);
    expect(result.project.findReplaceAutoRefresh).toBe(true);
    expect(result.diagnostics.debugConsoleLogging).toBe(false);
  });

  it("migrates version 5 settings with diagnostics defaults", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 5,
        settings: {
          editor: {
            wordWrap: "on",
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.editor.wordWrap).toBe("on");
    expect(result.diagnostics.debugConsoleLogging).toBe(false);
  });

  it("round-trips a persisted debug logging setting", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 6,
        settings: {
          diagnostics: {
            debugConsoleLogging: true,
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.diagnostics.debugConsoleLogging).toBe(true);
  });

  it("migrates version 6 settings with query history defaults", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 6,
        settings: {
          diagnostics: {
            debugConsoleLogging: true,
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.queryHistory).toMatchObject({
      enabled: true,
      maxEntries: 500,
      maxAgeDays: 30,
      entries: [],
    });
  });

  it("normalizes app snippets and ignores malformed entries", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 11,
        settings: {
          snippets: {
            app: [
              {
                id: "snippet-1",
                name: "  List users  ",
                databaseKinds: ["postgresql", "postgresql", "missing"],
                query: "SELECT * FROM users;",
                tags: [" admin ", "admin", "reporting"],
                folderPath: " Queries / Queries / Admin ",
                createdAt: "2026-07-03T00:00:00.000Z",
                updatedAt: "2026-07-03T00:00:00.000Z",
              },
              {
                id: "bad-snippet",
                name: "",
                databaseKinds: ["postgresql"],
                query: "",
                tags: [],
                createdAt: "2026-07-03T00:00:00.000Z",
                updatedAt: "2026-07-03T00:00:00.000Z",
              },
            ],
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.snippets.app).toEqual([
      expect.objectContaining({
        id: "snippet-1",
        name: "List users",
        databaseKinds: ["postgresql"],
        query: "SELECT * FROM users;",
        tags: ["admin", "reporting"],
        folderPath: "Queries/Admin",
      }),
    ]);
  });

  it("defaults malformed debug logging settings", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 6,
        settings: {
          diagnostics: {
            debugConsoleLogging: "yes",
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.diagnostics.debugConsoleLogging).toBe(false);
  });

  it("parses valid version 3 settings with tool-window layout", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          workspace: {
            tabSwitchingMode: "lastViewed",
            scratchpadSession: {
              tabs: [
                {
                  id: "scratch-1",
                  title: "Notes",
                  query: "select 1;",
                },
              ],
              activeTabId: "scratch-1",
            },
            restoreSessionOnLaunch: false,
            restoreProjectOnLaunch: true,
            restoreScratchpadOnLaunch: false,
            confirmBeforeClosingDirtyTabs: false,
            confirmBeforeClosingWindow: false,
            rememberActiveConnection: true,
            defaultNewTabConnectionMode: "none",
            activeConnectionId: "connection-1",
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
          results: {
            showColumnTypes: false,
            showRowNumbers: false,
            rowLimit: 5000,
            initialActivePane: "logs",
            rememberLastOutputFormat: true,
            defaultOutputFormats: {
              postgresql: "json",
              sqlite: "table",
              mongodb: "table",
              neo4j: "graph",
              azuresql: "json",
            },
          },
          layout: {
            toolWindows: {
              leftDock: {
                order: [],
              },
              rightDock: {
                activeId: "projectFiles",
                order: ["projectFiles", "databaseSchemas"],
                widths: {
                  projectFiles: 420,
                  databaseSchemas: 420,
                },
              },
              openIds: ["projectFiles", "databaseSchemas"],
            },
            toolWindowDefaults: {
              projectFiles: {
                openOnStartup: false,
                defaultSide: "right",
              },
              databaseSchemas: {
                openOnStartup: true,
                defaultSide: "left",
              },
            },
            editorResultsPaneRatio: 0.62,
          },
          notifications: {
            maxVisibleToasts: 3,
            successToastDurationMs: 2500,
            errorToastDurationMs: 9000,
          },
          appearance: {
            appColorScheme: "visual-studio-light",
            editorColorScheme: "jetbrains-darcula",
          },
          project: {
            showHiddenFiles: false,
            fileFilterMode: "queryFiles",
            restoreExpandedFolders: true,
            findReplaceAutoRefresh: false,
            expandedPaths: ["/tmp/project/queries", "/tmp/project/queries"],
          },
          recentFiles: [
            {
              path: "/tmp/project/queries/orders.sql",
              name: "orders.sql",
              lastOpenedAt: "2026-03-21T10:30:00.000Z",
            },
            {
              path: "/tmp/project/queries/orders.sql",
              name: "orders.sql",
              lastOpenedAt: "2026-03-21T10:00:00.000Z",
            },
          ],
          recentProjects: [
            {
              path: "/tmp/project",
              name: "project",
              lastOpenedAt: "2026-03-21T09:00:00.000Z",
            },
          ],
          activeProjectRootPath: "/tmp/project",
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.workspace.tabSwitchingMode).toBe("lastViewed");
    expect(result.workspace.scratchpadSession).toEqual({
      tabs: [
        {
          id: "scratch-1",
          title: "Notes",
          query: "select 1;",
          connectionId: undefined,
          variables: [],
        },
      ],
      activeTabId: "scratch-1",
    });
    expect(result.workspace.restoreProjectOnLaunch).toBe(true);
    expect(result.workspace.restoreScratchpadOnLaunch).toBe(false);
    expect(result.workspace.confirmBeforeClosingDirtyTabs).toBe(false);
    expect(result.workspace.confirmBeforeClosingWindow).toBe(false);
    expect(result.workspace.rememberActiveConnection).toBe(true);
    expect(result.workspace.defaultNewTabConnectionMode).toBe("none");
    expect(result.workspace.activeConnectionId).toBe("connection-1");
    expect(result.editor.wordWrap).toBe("on");
    expect(result.editor.lineNumbers).toBe(false);
    expect(result.editor.renderWhitespace).toBe("all");
    expect(result.editor.scrollBeyondLastLine).toBe(true);
    expect(result.editor.tabSize).toBe(2);
    expect(result.editor.insertSpaces).toBe(false);
    expect(result.editor.fontSize).toBe(16);
    expect(result.editor.lineHeight).toBe(26);
    expect(result.editor.minimap).toBe(true);
    expect(result.editor.fontLigatures).toBe(false);
    expect(result.results.showColumnTypes).toBe(false);
    expect(result.results.showRowNumbers).toBe(false);
    expect(result.results.rowLimit).toBe(5000);
    expect(result.results.initialActivePane).toBe("logs");
    expect(result.results.rememberLastOutputFormat).toBe(true);
    expect(result.results.defaultOutputFormats).toEqual({
      postgresql: "json",
      sqlite: "table",
      mongodb: "table",
      neo4j: "graph",
      azuresql: "json",
    });
    expect(result.layout.toolWindows).toEqual({
      leftDock: {
        activeId: undefined,
        order: ["searchResults"],
        width: undefined,
      },
      rightDock: {
        activeId: "projectFiles",
        order: [
          "projectFiles",
          "databaseSchemas",
          "queryHistory",
          "snippets",
          "diagnosticsLogs",
          "storedVariables",
        ],
        width: 420,
      },
      floatingModals: [],
      openIds: ["projectFiles", "databaseSchemas"],
    });
    expect(result.layout.toolWindowDefaults).toEqual({
      projectFiles: {
        openOnStartup: false,
        defaultSide: "right",
      },
      databaseSchemas: {
        openOnStartup: true,
        defaultSide: "left",
      },
      searchResults: {
        openOnStartup: false,
        defaultSide: "left",
      },
      queryHistory: {
        openOnStartup: false,
        defaultSide: "right",
      },
      snippets: {
        openOnStartup: false,
        defaultSide: "right",
      },
      diagnosticsLogs: {
        openOnStartup: false,
        defaultSide: "right",
      },
      storedVariables: {
        openOnStartup: false,
        defaultSide: "right",
      },
    });
    expect(result.layout.editorResultsPaneRatio).toBe(0.62);
    expect(result.notifications).toEqual({
      maxVisibleToasts: 3,
      successToastDurationMs: 2500,
      errorToastDurationMs: 9000,
    });
    expect(result.appearance).toEqual({
      appColorScheme: "visual-studio-light",
      editorColorScheme: "jetbrains-darcula",
    });
    expect(result.project).toEqual({
      showHiddenFiles: false,
      fileFilterMode: "queryFiles",
      restoreExpandedFolders: true,
      findReplaceAutoRefresh: false,
      expandedPaths: ["/tmp/project/queries"],
    });
    expect(result.recentFiles).toEqual([
      {
        path: "/tmp/project/queries/orders.sql",
        name: "orders.sql",
        lastOpenedAt: "2026-03-21T10:30:00.000Z",
      },
    ]);
    expect(result.recentProjects).toEqual([
      {
        path: "/tmp/project",
        name: "project",
        lastOpenedAt: "2026-03-21T09:00:00.000Z",
      },
    ]);
    expect(result.activeProjectRootPath).toBe("/tmp/project");
  });

  it("migrates version 2 navigatorPaneRatio into tool-window state", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 2,
        settings: {
          workspace: {
            tabSwitchingMode: "lastViewed",
          },
          layout: {
            navigatorPaneRatio: 0.24,
            editorResultsPaneRatio: 0.62,
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.workspace.tabSwitchingMode).toBe("lastViewed");
    expect(result.workspace.restoreProjectOnLaunch).toBe(true);
    expect(result.workspace.restoreScratchpadOnLaunch).toBe(true);
    expect(result.layout.toolWindows).toEqual({
      leftDock: {
        activeId: "projectFiles",
        order: ["projectFiles", "databaseSchemas", "searchResults"],
        width: 384,
      },
      rightDock: {
        activeId: undefined,
        order: ["queryHistory", "snippets", "diagnosticsLogs", "storedVariables"],
        width: undefined,
      },
      floatingModals: [],
      openIds: ["projectFiles", "databaseSchemas"],
    });
    expect(result.layout.toolWindowDefaults).toEqual(
      DEFAULT_APP_SETTINGS.layout.toolWindowDefaults,
    );
    expect(result.layout.editorResultsPaneRatio).toBe(0.62);
  });

  it("migrates legacy flat settings into the nested shape", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: {
          tabSwitchingMode: "lastViewed",
          editorWordWrap: "on",
          showColumnTypes: false,
          queryRowLimit: 5000,
          defaultResultFormats: {
            neo4j: "json",
          },
          navigatorPaneRatio: 0.24,
          activeProjectRootPath: "/tmp/project",
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.workspace.tabSwitchingMode).toBe("lastViewed");
    expect(result.workspace.scratchpadSession).toEqual({
      tabs: [],
      activeTabId: undefined,
    });
    expect(result.workspace.restoreProjectOnLaunch).toBe(true);
    expect(result.workspace.restoreScratchpadOnLaunch).toBe(true);
    expect(result.workspace.confirmBeforeClosingDirtyTabs).toBe(true);
    expect(result.workspace.confirmBeforeClosingWindow).toBe(true);
    expect(result.workspace.rememberActiveConnection).toBe(false);
    expect(result.workspace.defaultNewTabConnectionMode).toBe("active");
    expect(result.workspace.activeConnectionId).toBeUndefined();
    expect(result.editor.wordWrap).toBe("on");
    expect(result.editor.lineNumbers).toBe(true);
    expect(result.editor.renderWhitespace).toBe("selection");
    expect(result.editor.scrollBeyondLastLine).toBe(false);
    expect(result.editor.tabSize).toBe(4);
    expect(result.editor.insertSpaces).toBe(true);
    expect(result.editor.fontSize).toBe(14);
    expect(result.editor.lineHeight).toBe(22);
    expect(result.editor.minimap).toBe(false);
    expect(result.editor.fontLigatures).toBe(true);
    expect(result.results.showColumnTypes).toBe(false);
    expect(result.results.showRowNumbers).toBe(true);
    expect(result.results.rowLimit).toBe(5000);
    expect(result.results.initialActivePane).toBe("firstResult");
    expect(result.results.rememberLastOutputFormat).toBe(false);
    expect(result.results.defaultOutputFormats.neo4j).toBe("json");
    expect(result.results.defaultOutputFormats.postgresql).toBe("table");
    expect(result.layout.toolWindows.leftDock.width).toBe(384);
    expect(result.layout.editorResultsPaneRatio).toBe(0.56);
    expect(result.notifications).toEqual({
      maxVisibleToasts: 5,
      successToastDurationMs: 4200,
      errorToastDurationMs: 7000,
    });
    expect(result.appearance).toEqual({
      appColorScheme: "dbadger-dark",
      editorColorScheme: "dbadger-dark",
    });
    expect(result.project).toEqual({
      showHiddenFiles: true,
      fileFilterMode: "all",
      restoreExpandedFolders: false,
      findReplaceAutoRefresh: true,
      expandedPaths: [],
    });
    expect(result.activeProjectRootPath).toBe("/tmp/project");
  });

  it("returns defaults when version is unknown", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({ version: 99, settings: {} }),
    );

    const result = await loadAppSettings();

    expect(result).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("throws when JSON is corrupt", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue("not json at all{{{");

    await expect(loadAppSettings()).rejects.toThrow();
  });

  it("returns defaults when settings is null", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({ version: 3, settings: null }),
    );

    const result = await loadAppSettings();

    expect(result).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("fills in defaults for missing nested groups", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          editor: { wordWrap: "on" },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.workspace.tabSwitchingMode).toBe("cycle");
    expect(result.workspace.scratchpadSession).toEqual({
      tabs: [],
      activeTabId: undefined,
    });
    expect(result.workspace.restoreProjectOnLaunch).toBe(true);
    expect(result.workspace.restoreScratchpadOnLaunch).toBe(true);
    expect(result.workspace.confirmBeforeClosingDirtyTabs).toBe(true);
    expect(result.workspace.confirmBeforeClosingWindow).toBe(true);
    expect(result.editor.wordWrap).toBe("on");
    expect(result.editor.lineNumbers).toBe(true);
    expect(result.editor.renderWhitespace).toBe("selection");
    expect(result.editor.scrollBeyondLastLine).toBe(false);
    expect(result.editor.tabSize).toBe(4);
    expect(result.editor.insertSpaces).toBe(true);
    expect(result.editor.fontSize).toBe(14);
    expect(result.editor.lineHeight).toBe(22);
    expect(result.editor.minimap).toBe(false);
    expect(result.editor.fontLigatures).toBe(true);
    expect(result.results.showColumnTypes).toBe(true);
    expect(result.results.showRowNumbers).toBe(true);
    expect(result.results.rowLimit).toBe(1000);
    expect(result.results.initialActivePane).toBe("firstResult");
    expect(result.results.rememberLastOutputFormat).toBe(false);
    expect(result.results.defaultOutputFormats).toEqual({
      postgresql: "table",
      sqlite: "table",
      mongodb: "json",
      neo4j: "graph",
      azuresql: "table",
    });
    expect(result.layout.toolWindows).toEqual(DEFAULT_APP_SETTINGS.layout.toolWindows);
    expect(result.layout.toolWindowDefaults).toEqual(
      DEFAULT_APP_SETTINGS.layout.toolWindowDefaults,
    );
    expect(result.layout.editorResultsPaneRatio).toBe(0.56);
    expect(result.notifications).toEqual({
      maxVisibleToasts: 5,
      successToastDurationMs: 4200,
      errorToastDurationMs: 7000,
    });
    expect(result.appearance).toEqual({
      appColorScheme: "dbadger-dark",
      editorColorScheme: "dbadger-dark",
    });
    expect(result.project).toEqual({
      showHiddenFiles: true,
      fileFilterMode: "all",
      restoreExpandedFolders: false,
      findReplaceAutoRefresh: true,
      expandedPaths: [],
    });
  });

  it("defaults showColumnTypes when the stored value is invalid", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          results: {
            showColumnTypes: "yes",
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.results.showColumnTypes).toBe(true);
  });

  it("defaults rowLimit when the stored value is invalid", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          results: {
            rowLimit: -1,
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.results.rowLimit).toBe(1000);
  });

  it("derives split restore settings from the legacy restoreSessionOnLaunch value", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          workspace: {
            restoreSessionOnLaunch: false,
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.workspace.restoreProjectOnLaunch).toBe(false);
    expect(result.workspace.restoreScratchpadOnLaunch).toBe(false);
  });

  it("defaults invalid result output formats by database kind", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          results: {
            defaultOutputFormats: {
              postgresql: "graph",
              sqlite: "json",
              mongodb: "bogus",
              neo4j: "table",
              azuresql: 42,
            },
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.results.defaultOutputFormats).toEqual({
      postgresql: "graph",
      sqlite: "json",
      mongodb: "json",
      neo4j: "table",
      azuresql: "table",
    });
  });

  it("defaults invalid editor display and tool-window default settings", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          editor: {
            lineNumbers: "yes",
            renderWhitespace: "everywhere",
            scrollBeyondLastLine: "no",
            tabSize: 99,
            insertSpaces: "tabs",
          },
          layout: {
            toolWindowDefaults: {
              projectFiles: {
                openOnStartup: "sometimes",
                defaultSide: "center",
              },
              databaseSchemas: {
                openOnStartup: false,
                defaultSide: "right",
              },
            },
          },
          results: {
            showRowNumbers: "always",
          },
          workspace: {
            confirmBeforeClosingDirtyTabs: "maybe",
            confirmBeforeClosingWindow: 0,
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.editor).toMatchObject({
      lineNumbers: true,
      renderWhitespace: "selection",
      scrollBeyondLastLine: false,
      tabSize: 8,
      insertSpaces: true,
    });
    expect(result.layout.toolWindowDefaults).toEqual({
      projectFiles: {
        openOnStartup: true,
        defaultSide: "left",
      },
      databaseSchemas: {
        openOnStartup: false,
        defaultSide: "right",
      },
      searchResults: {
        openOnStartup: false,
        defaultSide: "left",
      },
      queryHistory: {
        openOnStartup: false,
        defaultSide: "right",
      },
      snippets: {
        openOnStartup: false,
        defaultSide: "right",
      },
      diagnosticsLogs: {
        openOnStartup: false,
        defaultSide: "right",
      },
      storedVariables: {
        openOnStartup: false,
        defaultSide: "right",
      },
    });
    expect(result.results.showRowNumbers).toBe(true);
    expect(result.workspace.confirmBeforeClosingDirtyTabs).toBe(true);
    expect(result.workspace.confirmBeforeClosingWindow).toBe(true);
  });

  it("clamps invalid tool-window widths and ignores unknown ids", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          layout: {
            toolWindows: {
              leftDock: {
                activeId: "bogus",
                order: ["navigator", "bogus"],
                widths: {
                  navigator: 10,
                  bogus: 333,
                },
              },
              rightDock: {
                order: ["bogus"],
                widths: {
                  navigator: 999,
                },
              },
              openIds: ["bogus", "navigator"],
            },
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.layout.toolWindows).toEqual({
      leftDock: {
        activeId: "projectFiles",
        order: ["projectFiles", "databaseSchemas", "searchResults"],
        width: undefined,
      },
      rightDock: {
        activeId: undefined,
        order: ["queryHistory", "snippets", "diagnosticsLogs", "storedVariables"],
        width: undefined,
      },
      floatingModals: [],
      openIds: ["projectFiles", "databaseSchemas"],
    });
  });

  it("migrates version 3 navigator layouts into the split tool windows", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          layout: {
            toolWindows: {
              leftDock: {
                activeId: "navigator",
                order: ["navigator"],
                widths: {
                  navigator: 390,
                },
              },
              rightDock: {
                order: [],
                widths: {},
              },
              openIds: ["navigator"],
            },
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.layout.toolWindows).toEqual({
      leftDock: {
        activeId: "projectFiles",
        order: ["projectFiles", "databaseSchemas", "searchResults"],
        width: 390,
      },
      rightDock: {
        activeId: undefined,
        order: ["queryHistory", "snippets", "diagnosticsLogs", "storedVariables"],
        width: undefined,
      },
      floatingModals: [],
      openIds: ["projectFiles", "databaseSchemas"],
    });
  });

  it("normalizes malformed scratchpad sessions", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          workspace: {
            scratchpadSession: {
              tabs: [
                {
                  title: "",
                  databaseKind: "bogus",
                  query: 123,
                },
                {
                  id: "scratch-2",
                  title: "Saved",
                  databaseKind: "mongodb",
                  query: "select 2;",
                },
                {
                  id: "scratch-2",
                  title: "Duplicate",
                  query: "select 3;",
                },
              ],
              activeTabId: "missing",
            },
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.workspace.scratchpadSession).toEqual({
      tabs: [
        {
          id: "scratchpad-1",
          title: "Scratch 1",
          connectionId: undefined,
          query: "",
          variables: [],
        },
        {
          id: "scratch-2",
          title: "Saved",
          connectionId: undefined,
          databaseKind: "mongodb",
          query: "select 2;",
          variables: [],
        },
      ],
      activeTabId: "scratchpad-1",
    });
  });

  it("normalizes invalid editor, notifications, and project settings", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 3,
        settings: {
          editor: {
            lineNumbers: "visible",
            renderWhitespace: "spaces",
            scrollBeyondLastLine: "later",
            tabSize: 0,
            insertSpaces: "nope",
            fontSize: 99,
            lineHeight: 1,
            minimap: "yes",
            fontLigatures: 0,
          },
          layout: {
            toolWindowDefaults: {
              projectFiles: {
                openOnStartup: "yes",
                defaultSide: "middle",
              },
            },
            editorResultsPaneRatio: 0.9,
          },
          notifications: {
            maxVisibleToasts: 999,
            successToastDurationMs: -1,
            errorToastDurationMs: 999999,
          },
          appearance: {
            appColorScheme: "nord-night",
            editorColorScheme: "solarized-light",
          },
          project: {
            showHiddenFiles: "no",
            fileFilterMode: "everything",
            restoreExpandedFolders: "maybe",
            findReplaceAutoRefresh: "sometimes",
            expandedPaths: ["", "/tmp/project/queries", 42, "/tmp/project/queries"],
          },
          workspace: {
            defaultNewTabConnectionMode: "bogus",
          },
          results: {
            initialActivePane: "sidebar",
            rememberLastOutputFormat: "yes",
          },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.editor).toMatchObject({
      wordWrap: "off",
      lineNumbers: true,
      renderWhitespace: "selection",
      scrollBeyondLastLine: false,
      tabSize: 1,
      insertSpaces: true,
      fontSize: 24,
      lineHeight: 18,
      minimap: false,
      fontLigatures: true,
    });
    expect(result.layout.toolWindowDefaults).toEqual(
      DEFAULT_APP_SETTINGS.layout.toolWindowDefaults,
    );
    expect(result.layout.editorResultsPaneRatio).toBe(0.78);
    expect(result.notifications).toEqual({
      maxVisibleToasts: 10,
      successToastDurationMs: 1000,
      errorToastDurationMs: 30000,
    });
    expect(result.appearance).toEqual({
      appColorScheme: "dbadger-dark",
      editorColorScheme: "dbadger-dark",
    });
    expect(result.project).toEqual({
      showHiddenFiles: true,
      fileFilterMode: "all",
      restoreExpandedFolders: false,
      findReplaceAutoRefresh: true,
      expandedPaths: ["/tmp/project/queries"],
    });
    expect(result.workspace.defaultNewTabConnectionMode).toBe("active");
    expect(result.workspace.confirmBeforeClosingDirtyTabs).toBe(true);
    expect(result.workspace.confirmBeforeClosingWindow).toBe(true);
    expect(result.results.initialActivePane).toBe("firstResult");
    expect(result.results.rememberLastOutputFormat).toBe(false);
    expect(result.results.showRowNumbers).toBe(true);
  });
});

describe("settings persistence version", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLoggerForTests();
  });

  it("writes semver preferences during normal saves", async () => {
    await saveAppSettings(DEFAULT_APP_SETTINGS);

    const payload = JSON.parse(
      mockWriteTextFile.mock.calls[0]?.[1] as string,
    ) as { version: string };
    expect(payload.version).toBe("1.0.0");
  });

  it("logs a save reason during reasoned saves", async () => {
    const logEntries: LogEntry[] = [];
    setLoggerSink((entry) => logEntries.push(entry));

    await saveAppSettings(DEFAULT_APP_SETTINGS, { reason: "queryHistory" });

    expect(logEntries).toEqual([
      expect.objectContaining({
        event: "settings.save.start",
        payload: expect.objectContaining({ reason: "queryHistory" }),
      }),
      expect.objectContaining({
        event: "settings.save.success",
        payload: expect.objectContaining({ reason: "queryHistory" }),
      }),
    ]);
  });

  it("writes a true debug logging setting during normal saves", async () => {
    await saveAppSettings({
      ...DEFAULT_APP_SETTINGS,
      diagnostics: {
        debugConsoleLogging: true,
      },
    });

    const payload = JSON.parse(
      mockWriteTextFile.mock.calls[0]?.[1] as string,
    ) as { settings: { diagnostics?: { debugConsoleLogging?: boolean } } };
    expect(payload.settings.diagnostics?.debugConsoleLogging).toBe(true);
  });

  it("writes semver settings during settings export", async () => {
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
        },
        project: {
          ...DEFAULT_APP_SETTINGS.project,
          expandedPaths: ["/tmp/project/queries"],
        },
        activeProjectRootPath: "/tmp/project",
      }),
    ).toEqual({
      ...DEFAULT_APP_SETTINGS,
      workspace: {
        ...DEFAULT_APP_SETTINGS.workspace,
        activeConnectionId: "connection-1",
      },
      layout: {
        ...DEFAULT_APP_SETTINGS.layout,
        toolWindows: DEFAULT_APP_SETTINGS.layout.toolWindows,
      },
      project: {
        ...DEFAULT_APP_SETTINGS.project,
        expandedPaths: ["/tmp/project/queries"],
      },
      activeProjectRootPath: "/tmp/project",
    });
  });
});

describe("recent item settings helpers", () => {
  it("deduplicates and reorders recent files by recency", () => {
    const settingsWithHistory = recordRecentFile(
      recordRecentFile(DEFAULT_APP_SETTINGS, {
        path: "/tmp/project/queries/orders.sql",
        name: "orders.sql",
        lastOpenedAt: "2026-03-21T10:00:00.000Z",
      }),
      {
        path: "/tmp/project/queries/users.sql",
        name: "users.sql",
        lastOpenedAt: "2026-03-21T11:00:00.000Z",
      },
    );

    const result = recordRecentFile(settingsWithHistory, {
      path: "/tmp/project/queries/orders.sql",
      name: "orders.sql",
      lastOpenedAt: "2026-03-21T12:00:00.000Z",
    });

    expect(result.recentFiles).toEqual([
      {
        path: "/tmp/project/queries/orders.sql",
        name: "orders.sql",
        lastOpenedAt: "2026-03-21T12:00:00.000Z",
      },
      {
        path: "/tmp/project/queries/users.sql",
        name: "users.sql",
        lastOpenedAt: "2026-03-21T11:00:00.000Z",
      },
    ]);
  });

  it("limits recent projects to ten entries", () => {
    let settings = DEFAULT_APP_SETTINGS;

    for (let index = 0; index < 12; index += 1) {
      settings = recordRecentProject(settings, {
        path: `/tmp/project-${index}`,
        name: `project-${index}`,
        lastOpenedAt: `2026-03-21T${String(index).padStart(2, "0")}:00:00.000Z`,
      });
    }

    expect(settings.recentProjects).toHaveLength(10);
    expect(settings.recentProjects[0]?.path).toBe("/tmp/project-11");
    expect(settings.recentProjects[settings.recentProjects.length - 1]?.path).toBe(
      "/tmp/project-2",
    );
  });
});
