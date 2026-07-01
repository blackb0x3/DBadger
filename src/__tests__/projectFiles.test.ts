import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/path", () => ({
  basename: vi.fn(async (path: string) => path.split("/").filter(Boolean).pop() ?? path),
  dirname: vi.fn(async (path: string) => {
    const parts = path.split("/");
    parts.pop();
    return parts.join("/") || "/";
  }),
  join: vi.fn(async (...parts: string[]) => parts.join("/")),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  copyFile: vi.fn(),
  exists: vi.fn(),
  mkdir: vi.fn(),
  readDir: vi.fn(),
  readFile: vi.fn(),
  readTextFile: vi.fn(),
  remove: vi.fn(),
  rename: vi.fn(),
  writeFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

import {
  copyFile,
  exists,
  readDir,
  remove,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import {
  createProjectFile,
  deleteProjectEntry,
  duplicateProjectFile,
  readProjectEntries,
  readProjectTree,
} from "../lib/projectFiles";

const mockReadDir = vi.mocked(readDir);
const mockExists = vi.mocked(exists);
const mockWriteTextFile = vi.mocked(writeTextFile);
const mockCopyFile = vi.mocked(copyFile);
const mockRemove = vi.mocked(remove);

describe("readProjectEntries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExists.mockResolvedValue(false);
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

  it("recursively reads project directories and records child directory errors", async () => {
    mockReadDir.mockImplementation(async (path: string | URL) => {
      switch (String(path)) {
        case "/tmp/project":
          return [
            { name: "queries", isDirectory: true, isFile: false },
            { name: "scratch.sql", isDirectory: false, isFile: true },
          ] as never;
        case "/tmp/project/queries":
          return [
            { name: "nested", isDirectory: true, isFile: false },
            { name: "orders.sql", isDirectory: false, isFile: true },
          ] as never;
        case "/tmp/project/queries/nested":
          throw new Error("Permission denied");
        default:
          return [] as never;
      }
    });

    const result = await readProjectTree("/tmp/project", {
      showHiddenFiles: true,
      fileFilterMode: "queryFiles",
    });

    expect(result.directories["/tmp/project"]?.children).toEqual([
      { name: "queries", path: "/tmp/project/queries", kind: "directory" },
      { name: "scratch.sql", path: "/tmp/project/scratch.sql", kind: "file" },
    ]);
    expect(result.directories["/tmp/project/queries"]?.children).toEqual([
      {
        name: "nested",
        path: "/tmp/project/queries/nested",
        kind: "directory",
      },
      {
        name: "orders.sql",
        path: "/tmp/project/queries/orders.sql",
        kind: "file",
      },
    ]);
    expect(result.directories["/tmp/project/queries/nested"]).toEqual({
      children: [],
      error: "Permission denied",
    });
  });

  it("creates project files after validating names and collisions", async () => {
    const result = await createProjectFile("/tmp/project", "query.sql");

    expect(mockExists).toHaveBeenCalledWith("/tmp/project/query.sql");
    expect(mockWriteTextFile).toHaveBeenCalledWith("/tmp/project/query.sql", "");
    expect(result).toEqual({
      name: "query.sql",
      path: "/tmp/project/query.sql",
    });

    await expect(createProjectFile("/tmp/project", "../secret.sql")).rejects.toThrow(
      "reserved filename",
    );
  });

  it("duplicates files with the next available copy name", async () => {
    mockExists.mockImplementation(async (path: string | URL) =>
      String(path) === "/tmp/project/query copy.sql",
    );

    const result = await duplicateProjectFile("/tmp/project/query.sql");

    expect(mockCopyFile).toHaveBeenCalledWith(
      "/tmp/project/query.sql",
      "/tmp/project/query copy 2.sql",
    );
    expect(result).toEqual({
      name: "query copy 2.sql",
      path: "/tmp/project/query copy 2.sql",
    });
  });

  it("deletes directories recursively when requested", async () => {
    await deleteProjectEntry("/tmp/project/queries", true);

    expect(mockRemove).toHaveBeenCalledWith("/tmp/project/queries", {
      recursive: true,
    });
  });
});
