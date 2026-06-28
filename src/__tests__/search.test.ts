import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  readTextFile: vi.fn(),
}));

vi.mock("../lib/projectFiles", () => ({
  readProjectEntries: vi.fn(),
}));

import { readTextFile } from "@tauri-apps/plugin-fs";
import { readProjectEntries } from "../lib/projectFiles";
import { findSearchMatches, searchProjectFiles } from "../lib/search";

const mockReadTextFile = vi.mocked(readTextFile);
const mockReadProjectEntries = vi.mocked(readProjectEntries);

describe("findSearchMatches", () => {
  it("finds all case-insensitive matches with 1-based positions", () => {
    expect(findSearchMatches("Alpha\nbeta alpha\nALPHA", "alpha")).toEqual([
      { lineNumber: 1, column: 1, lineText: "Alpha" },
      { lineNumber: 2, column: 6, lineText: "beta alpha" },
      { lineNumber: 3, column: 1, lineText: "ALPHA" },
    ]);
  });

  it("supports case-sensitive search", () => {
    expect(
      findSearchMatches("Alpha\nbeta alpha\nALPHA", "Alpha", {
        caseSensitive: true,
      }),
    ).toEqual([{ lineNumber: 1, column: 1, lineText: "Alpha" }]);
  });

  it("matches regex patterns", () => {
    expect(findSearchMatches("aaaaab", "a+b")).toEqual([
      { lineNumber: 1, column: 1, lineText: "aaaaab" },
    ]);
  });

  it("returns no matches for invalid regex patterns", () => {
    expect(findSearchMatches("select 1", "[")).toEqual([]);
  });

  it("rejects nested quantified regex patterns", () => {
    expect(findSearchMatches("aaaaaaaaaaaaaaaa!", "(a+)+!")).toEqual([]);
  });
});

describe("searchProjectFiles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("scans project files recursively and groups matches by file", async () => {
    mockReadProjectEntries.mockImplementation(async (path: string) => {
      if (path === "/tmp/project") {
        return [
          { name: "queries", path: "/tmp/project/queries", kind: "directory" },
          { name: "readme.sql", path: "/tmp/project/readme.sql", kind: "file" },
        ];
      }

      if (path === "/tmp/project/queries") {
        return [
          { name: "orders.sql", path: "/tmp/project/queries/orders.sql", kind: "file" },
          { name: "users.sql", path: "/tmp/project/queries/users.sql", kind: "file" },
        ];
      }

      return [];
    });

    mockReadTextFile.mockImplementation(async (path) => {
      switch (String(path)) {
        case "/tmp/project/readme.sql":
          return "select 1;";
        case "/tmp/project/queries/orders.sql":
          return "select * from orders;\n-- orders report";
        case "/tmp/project/queries/users.sql":
          return "select * from users;";
        default:
          throw new Error(`Unexpected path: ${String(path)}`);
      }
    });

    const result = await searchProjectFiles("/tmp/project", "orders", {
      showHiddenFiles: true,
      fileFilterMode: "all",
    });

    expect(result).toEqual({
      files: [
        {
          path: "/tmp/project/queries/orders.sql",
          relativePath: "queries/orders.sql",
          matches: [
            {
              lineNumber: 1,
              column: 15,
              lineText: "select * from orders;",
            },
            {
              lineNumber: 2,
              column: 4,
              lineText: "-- orders report",
            },
          ],
        },
      ],
      scannedFileCount: 3,
      matchedFileCount: 1,
      totalMatchCount: 2,
    });
  });

  it("stops when the search is aborted", async () => {
    const controller = new AbortController();

    mockReadProjectEntries.mockImplementation(async (path: string) => {
      if (path === "/tmp/project") {
        return [
          { name: "one.sql", path: "/tmp/project/one.sql", kind: "file" },
          { name: "two.sql", path: "/tmp/project/two.sql", kind: "file" },
        ];
      }

      return [];
    });

    mockReadTextFile.mockImplementation(async (path) => {
      if (String(path) === "/tmp/project/one.sql") {
        controller.abort();
      }

      return "select 1;";
    });

    await expect(
      searchProjectFiles("/tmp/project", "select", {
        showHiddenFiles: true,
        fileFilterMode: "all",
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
