import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppConfig: 1 },
  exists: vi.fn(),
  mkdir: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

import { loadAppSettings, DEFAULT_APP_SETTINGS } from "../lib/settings";
import { exists, readTextFile } from "@tauri-apps/plugin-fs";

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

  it("parses valid stored settings", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: {
          tabSwitchingMode: "lastViewed",
          editorWordWrap: "on",
          showColumnTypes: false,
          navigatorPaneRatio: 0.24,
          activeProjectRootPath: "/tmp/project",
        },
      }),
    );
    const result = await loadAppSettings();
    expect(result.tabSwitchingMode).toBe("lastViewed");
    expect(result.editorWordWrap).toBe("on");
    expect(result.showColumnTypes).toBe(false);
    expect(result.navigatorPaneRatio).toBe(0.24);
    expect(result.activeProjectRootPath).toBe("/tmp/project");
  });

  it("returns defaults when version is wrong", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({ version: 99, settings: { tabSwitchingMode: "lastViewed" } }),
    );
    const result = await loadAppSettings();
    expect(result).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("returns defaults when JSON is corrupt", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue("not json at all{{{");
    await expect(loadAppSettings()).rejects.toThrow();
  });

  it("returns defaults when settings is null", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({ version: 1, settings: null }),
    );
    const result = await loadAppSettings();
    expect(result).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("defaults showColumnTypes to true when missing from stored settings", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { tabSwitchingMode: "cycle" },
      }),
    );
    const result = await loadAppSettings();
    expect(result.showColumnTypes).toBe(true);
  });

  it("defaults showColumnTypes to true when stored value is not a boolean", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { showColumnTypes: "yes" },
      }),
    );
    const result = await loadAppSettings();
    expect(result.showColumnTypes).toBe(true);
  });

  it("normalizes partial settings with only some fields present", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { editorWordWrap: "on" },
      }),
    );
    const result = await loadAppSettings();
    expect(result.tabSwitchingMode).toBe("cycle");
    expect(result.editorWordWrap).toBe("on");
    expect(result.showColumnTypes).toBe(true);
    expect(result.activeProjectRootPath).toBeUndefined();
  });

  it("defaults queryRowLimit to 1000 when missing", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { tabSwitchingMode: "cycle" },
      }),
    );
    const result = await loadAppSettings();
    expect(result.queryRowLimit).toBe(1000);
  });

  it("preserves a valid queryRowLimit", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { queryRowLimit: 5000 },
      }),
    );
    const result = await loadAppSettings();
    expect(result.queryRowLimit).toBe(5000);
  });

  it("defaults queryRowLimit when stored value is invalid", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { queryRowLimit: -1 },
      }),
    );
    const result = await loadAppSettings();
    expect(result.queryRowLimit).toBe(1000);
  });

  it("defaults navigatorPaneRatio when missing", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { tabSwitchingMode: "cycle" },
      }),
    );
    const result = await loadAppSettings();
    expect(result.navigatorPaneRatio).toBe(DEFAULT_APP_SETTINGS.navigatorPaneRatio);
  });

  it("clamps navigatorPaneRatio when stored value is too small", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { navigatorPaneRatio: 0.05 },
      }),
    );
    const result = await loadAppSettings();
    expect(result.navigatorPaneRatio).toBe(0.175);
  });

  it("clamps navigatorPaneRatio when stored value is too large", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        settings: { navigatorPaneRatio: 0.9 },
      }),
    );
    const result = await loadAppSettings();
    expect(result.navigatorPaneRatio).toBe(0.34);
  });
});
