import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

vi.mock("../lib/projectFiles", () => ({
  readProjectEntries: vi.fn(),
}));

import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { readProjectEntries } from "../lib/projectFiles";
import {
  applyProjectReplacements,
  findSearchMatches,
  searchProjectFiles,
} from "../lib/search";

const mockReadTextFile = vi.mocked(readTextFile);
const mockWriteTextFile = vi.mocked(writeTextFile);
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
    mockWriteTextFile.mockResolvedValue(undefined);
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
          content: "select * from orders;\n-- orders report",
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

  it("passes project visibility and file filter settings to every directory scan", async () => {
    mockReadProjectEntries.mockImplementation(async (path: string) => {
      if (path === "/tmp/project") {
        return [
          { name: "queries", path: "/tmp/project/queries", kind: "directory" },
        ];
      }

      return [];
    });

    const result = await searchProjectFiles("/tmp/project", "orders", {
      showHiddenFiles: false,
      fileFilterMode: "queryFiles",
    });

    expect(result).toEqual({
      files: [],
      scannedFileCount: 0,
      matchedFileCount: 0,
      totalMatchCount: 0,
    });
    expect(mockReadProjectEntries).toHaveBeenCalledWith("/tmp/project", {
      showHiddenFiles: false,
      fileFilterMode: "queryFiles",
    });
    expect(mockReadProjectEntries).toHaveBeenCalledWith("/tmp/project/queries", {
      showHiddenFiles: false,
      fileFilterMode: "queryFiles",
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

  it("builds replacement previews with JavaScript regex replacement semantics", async () => {
    mockReadProjectEntries.mockResolvedValue([
      { name: "queries.sql", path: "/tmp/project/queries.sql", kind: "file" },
    ]);
    mockReadTextFile.mockResolvedValue("select users_id from users;\nselect orders_id from orders;");

    const result = await searchProjectFiles("/tmp/project", "(users|orders)_id", {
      replacement: "$1.id",
      showHiddenFiles: true,
      fileFilterMode: "all",
    });

    expect(result.files).toEqual([
      {
        path: "/tmp/project/queries.sql",
        relativePath: "queries.sql",
        content: "select users_id from users;\nselect orders_id from orders;",
        replacementContent: "select users.id from users;\nselect orders.id from orders;",
        replacementCount: 2,
        matches: [
          {
            lineNumber: 1,
            column: 8,
            lineText: "select users_id from users;",
            replacementLineText: "select users.id from users;",
          },
          {
            lineNumber: 2,
            column: 8,
            lineText: "select orders_id from orders;",
            replacementLineText: "select orders.id from orders;",
          },
        ],
      },
    ]);
  });

  it("throws a visible error for invalid project search regex patterns", async () => {
    await expect(
      searchProjectFiles("/tmp/project", "[", {
        showHiddenFiles: true,
        fileFilterMode: "all",
      }),
    ).rejects.toThrow("valid regular expression");
  });

  it("applies all previewed replacements and reports counts", async () => {
    const files = [
      {
        path: "/tmp/project/one.sql",
        relativePath: "one.sql",
        content: "select users_id;",
        replacementContent: "select users.id;",
        replacementCount: 1,
        matches: [
          {
            lineNumber: 1,
            column: 8,
            lineText: "select users_id;",
            replacementLineText: "select users.id;",
          },
        ],
      },
      {
        path: "/tmp/project/two.sql",
        relativePath: "two.sql",
        content: "select orders_id;",
        replacementContent: "select orders.id;",
        replacementCount: 1,
        matches: [
          {
            lineNumber: 1,
            column: 8,
            lineText: "select orders_id;",
            replacementLineText: "select orders.id;",
          },
        ],
      },
    ];
    mockReadTextFile.mockImplementation(async (path) =>
      path === "/tmp/project/one.sql" ? "select users_id;" : "select orders_id;",
    );

    const result = await applyProjectReplacements(files);

    expect(result).toMatchObject({
      appliedFileCount: 2,
      appliedReplacementCount: 2,
      appliedFiles: ["/tmp/project/one.sql", "/tmp/project/two.sql"],
      dirtyFiles: [],
      changedFiles: [],
      failedFiles: [],
    });
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/tmp/project/one.sql",
      "select users.id;",
    );
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/tmp/project/two.sql",
      "select orders.id;",
    );
  });

  it("applies replacements to selected files only", async () => {
    const files = [
      {
        path: "/tmp/project/one.sql",
        relativePath: "one.sql",
        content: "select users_id;",
        replacementContent: "select users.id;",
        replacementCount: 1,
        matches: [{ lineNumber: 1, column: 8, lineText: "select users_id;" }],
      },
      {
        path: "/tmp/project/two.sql",
        relativePath: "two.sql",
        content: "select orders_id;",
        replacementContent: "select orders.id;",
        replacementCount: 1,
        matches: [{ lineNumber: 1, column: 8, lineText: "select orders_id;" }],
      },
    ];
    mockReadTextFile.mockResolvedValue("select orders_id;");

    const result = await applyProjectReplacements(files, {
      paths: ["/tmp/project/two.sql"],
    });

    expect(result.appliedFiles).toEqual(["/tmp/project/two.sql"]);
    expect(mockWriteTextFile).toHaveBeenCalledTimes(1);
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/tmp/project/two.sql",
      "select orders.id;",
    );
  });

  it("blocks replacements when a targeted open file tab is dirty", async () => {
    const files = [
      {
        path: "/tmp/project/one.sql",
        relativePath: "one.sql",
        content: "select users_id;",
        replacementContent: "select users.id;",
        replacementCount: 1,
        matches: [{ lineNumber: 1, column: 8, lineText: "select users_id;" }],
      },
    ];

    const result = await applyProjectReplacements(files, {
      openFiles: [{ path: "/tmp/project/one.sql", dirty: true }],
    });

    expect(result).toMatchObject({
      appliedFileCount: 0,
      appliedReplacementCount: 0,
      dirtyFiles: ["/tmp/project/one.sql"],
    });
    expect(mockReadTextFile).not.toHaveBeenCalled();
    expect(mockWriteTextFile).not.toHaveBeenCalled();
  });

  it("notifies clean open file tabs after replacing their disk content", async () => {
    const onFileReplaced = vi.fn();
    const files = [
      {
        path: "/tmp/project/one.sql",
        relativePath: "one.sql",
        content: "select users_id;",
        replacementContent: "select users.id;",
        replacementCount: 1,
        matches: [{ lineNumber: 1, column: 8, lineText: "select users_id;" }],
      },
    ];
    mockReadTextFile.mockResolvedValue("select users_id;");

    await applyProjectReplacements(files, {
      openFiles: [{ path: "/tmp/project/one.sql", dirty: false }],
      onFileReplaced,
    });

    expect(onFileReplaced).toHaveBeenCalledWith(
      "/tmp/project/one.sql",
      "select users.id;",
    );
  });

  it("skips files that changed after the preview was built", async () => {
    const files = [
      {
        path: "/tmp/project/one.sql",
        relativePath: "one.sql",
        content: "select users_id;",
        replacementContent: "select users.id;",
        replacementCount: 1,
        matches: [{ lineNumber: 1, column: 8, lineText: "select users_id;" }],
      },
    ];
    mockReadTextFile.mockResolvedValue("select user_id;");

    const result = await applyProjectReplacements(files);

    expect(result).toMatchObject({
      appliedFileCount: 0,
      appliedReplacementCount: 0,
      changedFiles: ["/tmp/project/one.sql"],
    });
    expect(mockWriteTextFile).not.toHaveBeenCalled();
  });
});
