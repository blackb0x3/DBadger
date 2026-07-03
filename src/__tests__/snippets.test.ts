import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/path", () => ({
  join: (...parts: string[]) => Promise.resolve(parts.join("/")),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  exists: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

import { exists, readTextFile } from "@tauri-apps/plugin-fs";
import {
  filterSnippets,
  loadProjectSnippets,
  makeQuerySnippet,
  mergeSnippets,
  parseSnippetLibraryJson,
  serializeSnippetLibrary,
  updateQuerySnippet,
} from "../lib/snippets";
import type { QuerySnippet } from "../types";

const mockExists = vi.mocked(exists);
const mockReadTextFile = vi.mocked(readTextFile);

function snippet(overrides?: Partial<QuerySnippet>): QuerySnippet {
  return {
    id: "snippet-1",
    name: "List users",
    databaseKinds: ["postgresql"],
    query: "SELECT * FROM users;",
    tags: ["admin"],
    folderPath: "Queries/Admin",
    createdAt: "2026-07-03T00:00:00.000Z",
    updatedAt: "2026-07-03T00:00:00.000Z",
    ...overrides,
  };
}

describe("snippet helpers", () => {
  it("creates and updates normalized snippets", () => {
    const created = makeQuerySnippet({
      id: "snippet-1",
      name: "  List users  ",
      databaseKinds: ["postgresql", "postgresql"],
      query: "SELECT 1;",
      tags: [" admin ", "admin", "reporting"],
      folderPath: " Queries / Queries / Admin ",
      createdAt: "2026-07-03T00:00:00.000Z",
      updatedAt: "2026-07-03T00:00:00.000Z",
    });

    expect(created).toMatchObject({
      id: "snippet-1",
      name: "List users",
      databaseKinds: ["postgresql"],
      tags: ["admin", "reporting"],
      folderPath: "Queries/Admin",
    });

    const updated = updateQuerySnippet(created, {
      name: "List orders",
      databaseKinds: ["sqlite"],
      query: "SELECT * FROM orders;",
      tags: [],
      updatedAt: "2026-07-03T01:00:00.000Z",
    });

    expect(updated).toMatchObject({
      id: created.id,
      name: "List orders",
      createdAt: created.createdAt,
      updatedAt: "2026-07-03T01:00:00.000Z",
    });
  });

  it("skips malformed imported snippets and duplicate ids", () => {
    const parsed = parseSnippetLibraryJson(
      JSON.stringify({
        version: 1,
        snippets: [
          snippet(),
          snippet({ name: "Duplicate" }),
          { id: "bad", name: "", databaseKinds: ["postgresql"], query: "" },
          { id: "bad-kind", name: "Bad", databaseKinds: ["oracle"], query: "x" },
        ],
      }),
    );

    expect(parsed.library.snippets).toEqual([snippet()]);
    expect(parsed.skippedCount).toBe(3);
  });

  it("merges imports by id and inserts new snippets", () => {
    const current = [snippet({ id: "snippet-1", name: "Old" })];
    const imported = [
      snippet({ id: "snippet-1", name: "Updated" }),
      snippet({ id: "snippet-2", name: "New" }),
    ];

    const merged = mergeSnippets(current, imported);

    expect(merged.updatedCount).toBe(1);
    expect(merged.insertedCount).toBe(1);
    expect(merged.snippets.map((entry) => entry.name).sort()).toEqual([
      "New",
      "Updated",
    ]);
  });

  it("filters by database, tags, folder, and search text", () => {
    const snippets = [
      snippet({ id: "snippet-1", tags: ["admin", "reporting"] }),
      snippet({
        id: "snippet-2",
        name: "Movie lookup",
        databaseKinds: ["mongodb"],
        folderPath: "Documents",
        tags: ["movies"],
        query: "{ \"collection\": \"movies\" }",
      }),
    ];

    expect(
      filterSnippets(snippets, {
        databaseKind: "postgresql",
        folderPath: "Queries/Admin",
        tags: ["admin"],
        searchText: "users",
      }),
    ).toEqual([snippets[0]]);
  });

  it("serializes and parses the project snippets file shape", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(serializeSnippetLibrary([snippet()]));

    await expect(loadProjectSnippets("/tmp/project")).resolves.toEqual([snippet()]);
    expect(mockReadTextFile).toHaveBeenCalledWith(
      "/tmp/project/.dbadgersnippets",
    );
  });
});
