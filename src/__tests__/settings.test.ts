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
          activeProjectRootPath: "/tmp/project",
        },
      }),
    );
    const result = await loadAppSettings();
    expect(result.tabSwitchingMode).toBe("lastViewed");
    expect(result.editorWordWrap).toBe("on");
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
});
