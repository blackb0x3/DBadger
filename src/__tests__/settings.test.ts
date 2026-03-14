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
          },
          editor: {
            wordWrap: "on",
          },
          results: {
            showColumnTypes: false,
            rowLimit: 5000,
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
    expect(result.editor.wordWrap).toBe("on");
    expect(result.results.showColumnTypes).toBe(false);
    expect(result.results.rowLimit).toBe(5000);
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
          navigatorPaneRatio: 0.24,
          activeProjectRootPath: "/tmp/project",
        },
      }),
    );

    const result = await loadAppSettings();

    expect(result.workspace.tabSwitchingMode).toBe("lastViewed");
    expect(result.editor.wordWrap).toBe("on");
    expect(result.results.showColumnTypes).toBe(false);
    expect(result.results.rowLimit).toBe(5000);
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
    expect(result.editor.wordWrap).toBe("on");
    expect(result.results.showColumnTypes).toBe(true);
    expect(result.results.rowLimit).toBe(1000);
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
});

describe("makeResetAppSettings", () => {
  it("preserves the active project path while resetting user preferences", () => {
    expect(makeResetAppSettings("/tmp/project")).toEqual({
      ...DEFAULT_APP_SETTINGS,
      activeProjectRootPath: "/tmp/project",
    });
  });
});

