import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/path", () => ({
  basename: vi.fn(),
  join: vi.fn(async (...parts: string[]) => parts.join("/")),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  readDir: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

import { readDir } from "@tauri-apps/plugin-fs";
import { readProjectEntries } from "../lib/projectFiles";

const mockReadDir = vi.mocked(readDir);

describe("readProjectEntries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("filters hidden entries and non-query files when requested", async () => {
    mockReadDir.mockResolvedValue([
      { name: ".git", isDirectory: true, isFile: false },
      { name: "queries", isDirectory: true, isFile: false },
      { name: "readme.md", isDirectory: false, isFile: true },
      { name: "notes.txt", isDirectory: false, isFile: true },
      { name: "query.sql", isDirectory: false, isFile: true },
      { name: ".env", isDirectory: false, isFile: true },
    ] as never);

    const result = await readProjectEntries("/tmp/project", {
      showHiddenFiles: false,
      fileFilterMode: "queryFiles",
    });

    expect(result).toEqual([
      { name: "queries", path: "/tmp/project/queries", kind: "directory" },
      { name: "notes.txt", path: "/tmp/project/notes.txt", kind: "file" },
      { name: "query.sql", path: "/tmp/project/query.sql", kind: "file" },
    ]);
  });

  it("includes hidden entries when requested while preserving query-file filtering", async () => {
    mockReadDir.mockResolvedValue([
      { name: ".git", isDirectory: true, isFile: false },
      { name: ".cache", isDirectory: true, isFile: false },
      { name: "queries", isDirectory: true, isFile: false },
      { name: ".env", isDirectory: false, isFile: true },
      { name: ".maintenance.sql", isDirectory: false, isFile: true },
      { name: "readme.md", isDirectory: false, isFile: true },
      { name: "query.sql", isDirectory: false, isFile: true },
    ] as never);

    const result = await readProjectEntries("/tmp/project", {
      showHiddenFiles: true,
      fileFilterMode: "queryFiles",
    });

    expect(result).toEqual([
      { name: ".cache", path: "/tmp/project/.cache", kind: "directory" },
      { name: ".git", path: "/tmp/project/.git", kind: "directory" },
      { name: "queries", path: "/tmp/project/queries", kind: "directory" },
      {
        name: ".maintenance.sql",
        path: "/tmp/project/.maintenance.sql",
        kind: "file",
      },
      { name: "query.sql", path: "/tmp/project/query.sql", kind: "file" },
    ]);
  });

  it("keeps all visible files when using the all-files filter", async () => {
    mockReadDir.mockResolvedValue([
      { name: "b.sql", isDirectory: false, isFile: true },
      { name: "a.md", isDirectory: false, isFile: true },
      { name: "dir", isDirectory: true, isFile: false },
    ] as never);

    const result = await readProjectEntries("/tmp/project", {
      showHiddenFiles: true,
      fileFilterMode: "all",
    });

    expect(result).toEqual([
      { name: "dir", path: "/tmp/project/dir", kind: "directory" },
      { name: "a.md", path: "/tmp/project/a.md", kind: "file" },
      { name: "b.sql", path: "/tmp/project/b.sql", kind: "file" },
    ]);
  });
});
