import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppConfig: 1 },
  exists: vi.fn(),
  mkdir: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

import { exists, readTextFile } from "@tauri-apps/plugin-fs";
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  makeResetAppSettings,
} from "../lib/settings";

const mockExists = vi.mocked(exists);
const mockReadTextFile = vi.mocked(readTextFile);

describe("loadAppSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns defaults when file does not exist", async () => {
    mockExists.mockResolvedValue(false);
    const result = await loadAppSettings();
    expect(result).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("parses valid nested settings", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 2,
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
          },
          editor: {
            wordWrap: "on",
          },
          results: {
            showColumnTypes: false,
            rowLimit: 5000,
            defaultOutputFormats: {
              postgresql: "json",
              sqlite: "table",
              mongodb: "table",
              neo4j: "graph",
              azuresql: "json",
            },
          },
          layout: {
            navigatorPaneRatio: 0.24,
          },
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
        },
      ],
      activeTabId: "scratch-1",
    });
    expect(result.editor.wordWrap).toBe("on");
    expect(result.results.showColumnTypes).toBe(false);
    expect(result.results.rowLimit).toBe(5000);
    expect(result.results.defaultOutputFormats).toEqual({
      postgresql: "json",
      sqlite: "table",
      mongodb: "table",
      neo4j: "graph",
      azuresql: "json",
    });
    expect(result.layout.navigatorPaneRatio).toBe(0.24);
    expect(result.activeProjectRootPath).toBe("/tmp/project");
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
    expect(result.workspace.scratchpadSession).toEqual({ tabs: [], activeTabId: undefined });
    expect(result.editor.wordWrap).toBe("on");
    expect(result.results.showColumnTypes).toBe(false);
    expect(result.results.rowLimit).toBe(5000);
    expect(result.results.defaultOutputFormats.neo4j).toBe("json");
    expect(result.results.defaultOutputFormats.postgresql).toBe("table");
    expect(result.layout.navigatorPaneRatio).toBe(0.24);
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
      JSON.stringify({ version: 2, settings: null }),
    );

    const result = await loadAppSettings();
    expect(result).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("fills in defaults for missing nested groups", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 2,
        settings: {
          editor: { wordWrap: "on" },
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.workspace.tabSwitchingMode).toBe("cycle");
    expect(result.workspace.scratchpadSession).toEqual({ tabs: [], activeTabId: undefined });
    expect(result.editor.wordWrap).toBe("on");
    expect(result.results.showColumnTypes).toBe(true);
    expect(result.results.rowLimit).toBe(1000);
    expect(result.results.defaultOutputFormats).toEqual({
      postgresql: "table",
      sqlite: "table",
      mongodb: "json",
      neo4j: "graph",
      azuresql: "table",
    });
    expect(result.layout.navigatorPaneRatio).toBe(0.175);
  });

  it("defaults showColumnTypes when the stored value is invalid", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 2,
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
        version: 2,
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

  it("defaults invalid result output formats by database kind", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 2,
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

  it("clamps navigatorPaneRatio when stored value is too small", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 2,
        settings: {
          layout: {
            navigatorPaneRatio: 0.05,
          },
        },
      }),
    );

    const result = await loadAppSettings();
    expect(result.layout.navigatorPaneRatio).toBe(0.175);
  });

  it("clamps navigatorPaneRatio when stored value is too large", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 2,
        settings: {
          layout: {
            navigatorPaneRatio: 0.9,
          },
        },
      }),
    );

    const result = await loadAppSettings();
    expect(result.layout.navigatorPaneRatio).toBe(0.34);
  });

  it("normalizes malformed scratchpad sessions", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 2,
        settings: {
          workspace: {
            scratchpadSession: {
              tabs: [
                {
                  title: "",
                  query: 123,
                },
                {
                  id: "scratch-2",
                  title: "Saved",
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
        },
        {
          id: "scratch-2",
          title: "Saved",
          connectionId: undefined,
          query: "select 2;",
        },
      ],
      activeTabId: "scratchpad-1",
    });
  });
});

describe("makeResetAppSettings", () => {
  it("preserves the active project path while resetting user preferences", () => {
    expect(makeResetAppSettings("/tmp/project")).toEqual({
      ...DEFAULT_APP_SETTINGS,
      activeProjectRootPath: "/tmp/project",
    });
  });
});
