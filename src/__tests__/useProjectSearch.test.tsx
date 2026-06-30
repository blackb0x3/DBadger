import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

vi.mock("../lib/projectFiles", () => ({
  readProjectEntries: vi.fn(),
}));

import { readTextFile } from "@tauri-apps/plugin-fs";
import { readProjectEntries } from "../lib/projectFiles";
import { useProjectSearch } from "../hooks/useProjectSearch";

const mockReadTextFile = vi.mocked(readTextFile);
const mockReadProjectEntries = vi.mocked(readProjectEntries);

describe("useProjectSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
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
});
