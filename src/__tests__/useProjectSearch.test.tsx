import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

vi.mock("../lib/projectFiles", () => ({
  readProjectEntries: vi.fn(),
}));

import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { readProjectEntries } from "../lib/projectFiles";
import { useProjectSearch } from "../hooks/useProjectSearch";

const mockReadTextFile = vi.mocked(readTextFile);
const mockWriteTextFile = vi.mocked(writeTextFile);
const mockReadProjectEntries = vi.mocked(readProjectEntries);

describe("useProjectSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockWriteTextFile.mockResolvedValue(undefined);
    mockReadProjectEntries.mockResolvedValue([
      { name: "users.sql", path: "/tmp/project/users.sql", kind: "file" },
    ]);
    mockReadTextFile.mockResolvedValue("select * from users;");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("refreshes search results automatically after find text changes", async () => {
    const { result } = renderHook(() =>
      useProjectSearch({
        project: { rootPath: "/tmp/project", name: "project" },
        showHiddenFiles: true,
        fileFilterMode: "all",
        autoRefresh: true,
      }),
    );

    act(() => {
      result.current.setSearchQuery("users");
    });

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.searchState.totalMatchCount).toBe(1);
    expect(mockReadProjectEntries).toHaveBeenCalledTimes(1);
  });

  it("clears search results when auto-refresh is enabled and find text is emptied", async () => {
    const { result } = renderHook(() =>
      useProjectSearch({
        project: { rootPath: "/tmp/project", name: "project" },
        showHiddenFiles: true,
        fileFilterMode: "all",
        autoRefresh: true,
      }),
    );

    act(() => {
      result.current.setSearchQuery("users");
    });

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.searchState.totalMatchCount).toBe(1);
    expect(mockReadProjectEntries).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.setSearchQuery("");
      await Promise.resolve();
    });

    expect(result.current.searchState.submittedQuery).toBe("");
    expect(result.current.searchState.files).toEqual([]);
    expect(result.current.searchState.scannedFileCount).toBe(0);
    expect(result.current.searchState.matchedFileCount).toBe(0);
    expect(result.current.searchState.totalMatchCount).toBe(0);
    expect(result.current.searchState.applyResult).toBeUndefined();
    expect(result.current.searchState.error).toBeUndefined();
    expect(mockReadProjectEntries).toHaveBeenCalledTimes(1);
  });

  it("clears search results for whitespace-only find text when auto-refresh is enabled", async () => {
    const { result } = renderHook(() =>
      useProjectSearch({
        project: { rootPath: "/tmp/project", name: "project" },
        showHiddenFiles: true,
        fileFilterMode: "all",
        autoRefresh: true,
      }),
    );

    act(() => {
      result.current.setSearchQuery("users");
    });

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.searchState.totalMatchCount).toBe(1);

    await act(async () => {
      result.current.setSearchQuery("   ");
      await Promise.resolve();
    });

    expect(result.current.searchState.query).toBe("   ");
    expect(result.current.searchState.submittedQuery).toBe("");
    expect(result.current.searchState.files).toEqual([]);
    expect(result.current.searchState.totalMatchCount).toBe(0);
    expect(mockReadProjectEntries).toHaveBeenCalledTimes(1);
  });

  it("waits for manual refresh when auto-refresh is disabled", async () => {
    const { result } = renderHook(() =>
      useProjectSearch({
        project: { rootPath: "/tmp/project", name: "project" },
        showHiddenFiles: true,
        fileFilterMode: "all",
        autoRefresh: false,
      }),
    );

    act(() => {
      result.current.setSearchQuery("users");
    });

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
    });

    expect(mockReadProjectEntries).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.runSearch();
    });

    expect(result.current.searchState.totalMatchCount).toBe(1);
  });

  it("keeps previous search results when auto-refresh is disabled and find text is emptied", async () => {
    const { result } = renderHook(() =>
      useProjectSearch({
        project: { rootPath: "/tmp/project", name: "project" },
        showHiddenFiles: true,
        fileFilterMode: "all",
        autoRefresh: false,
      }),
    );

    act(() => {
      result.current.setSearchQuery("users");
    });

    await act(async () => {
      await result.current.runSearch();
    });

    expect(result.current.searchState.totalMatchCount).toBe(1);

    act(() => {
      result.current.setSearchQuery("");
    });

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
    });

    expect(result.current.searchState.query).toBe("");
    expect(result.current.searchState.submittedQuery).toBe("users");
    expect(result.current.searchState.totalMatchCount).toBe(1);
    expect(result.current.searchState.files).toHaveLength(1);
  });

  it("removes only one replaced match from the current results", async () => {
    mockReadTextFile.mockResolvedValue("select id, id;");
    const { result } = renderHook(() =>
      useProjectSearch({
        project: { rootPath: "/tmp/project", name: "project" },
        showHiddenFiles: true,
        fileFilterMode: "all",
        autoRefresh: false,
      }),
    );

    act(() => {
      result.current.setSearchQuery("id");
      result.current.setSearchReplacement("xx");
    });

    await act(async () => {
      await result.current.runSearch();
    });

    const target = result.current.searchState.files[0]?.matches[0];
    expect(target?.occurrenceIndex).toBe(0);

    await act(async () => {
      await result.current.applyReplacement(
        "/tmp/project/users.sql",
        target?.occurrenceIndex ?? -1,
      );
    });

    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/tmp/project/users.sql",
      "select xx, id;",
    );
    expect(result.current.searchState.totalMatchCount).toBe(1);
    expect(result.current.searchState.matchedFileCount).toBe(1);
    expect(result.current.searchState.files[0]?.content).toBe(
      "select xx, id;",
    );
    expect(result.current.searchState.files[0]?.matches).toHaveLength(1);
  });

  it("removes all replaced matches on a selected line from the current results", async () => {
    mockReadTextFile.mockResolvedValue("select id, id;\nselect id;");
    const { result } = renderHook(() =>
      useProjectSearch({
        project: { rootPath: "/tmp/project", name: "project" },
        showHiddenFiles: true,
        fileFilterMode: "all",
        autoRefresh: false,
      }),
    );

    act(() => {
      result.current.setSearchQuery("id");
      result.current.setSearchReplacement("xx");
    });

    await act(async () => {
      await result.current.runSearch();
    });

    await act(async () => {
      await result.current.applyLineReplacement("/tmp/project/users.sql", 1);
    });

    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/tmp/project/users.sql",
      "select xx, xx;\nselect id;",
    );
    expect(result.current.searchState.totalMatchCount).toBe(1);
    expect(result.current.searchState.matchedFileCount).toBe(1);
    expect(result.current.searchState.files[0]?.content).toBe(
      "select xx, xx;\nselect id;",
    );
    expect(result.current.searchState.files[0]?.matches).toHaveLength(1);
    expect(result.current.searchState.applyResult?.appliedReplacementCount).toBe(2);
  });

  it("removes the file from results when its last match is replaced", async () => {
    mockReadTextFile.mockResolvedValue("select users_id;");
    const { result } = renderHook(() =>
      useProjectSearch({
        project: { rootPath: "/tmp/project", name: "project" },
        showHiddenFiles: true,
        fileFilterMode: "all",
        autoRefresh: false,
      }),
    );

    act(() => {
      result.current.setSearchQuery("users_id");
      result.current.setSearchReplacement("users.id");
    });

    await act(async () => {
      await result.current.runSearch();
    });

    const target = result.current.searchState.files[0]?.matches[0];
    await act(async () => {
      await result.current.applyReplacement(
        "/tmp/project/users.sql",
        target?.occurrenceIndex ?? -1,
      );
    });

    expect(result.current.searchState.files).toEqual([]);
    expect(result.current.searchState.totalMatchCount).toBe(0);
    expect(result.current.searchState.matchedFileCount).toBe(0);
  });
});
