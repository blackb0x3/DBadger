import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/path", () => ({
  basename: vi.fn(async (path: string) => path.split("/").pop() ?? path),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  exists: vi.fn(),
}));

vi.mock("../lib/projectFiles", () => ({
  createProjectFile: vi.fn(),
  createProjectFolder: vi.fn(),
  deleteProjectEntry: vi.fn(),
  duplicateProjectFile: vi.fn(),
  duplicateProjectFolder: vi.fn(),
  pickProjectDirectory: vi.fn(),
  readProjectTree: vi.fn(),
  renameProjectEntry: vi.fn(),
}));

import { exists } from "@tauri-apps/plugin-fs";
import { readProjectTree } from "../lib/projectFiles";
import { useProjectWorkspace } from "../hooks/useProjectWorkspace";

const mockExists = vi.mocked(exists);
const mockReadProjectTree = vi.mocked(readProjectTree);

describe("useProjectWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExists.mockResolvedValue(true);
    mockReadProjectTree.mockResolvedValue({
      directories: {
        "/tmp/project": {
          children: [
            { name: "queries", path: "/tmp/project/queries", kind: "directory" },
          ],
        },
        "/tmp/project/queries": {
          children: [
            {
              name: "orders.sql",
              path: "/tmp/project/queries/orders.sql",
              kind: "file",
            },
          ],
        },
      },
    });
  });

  it("eagerly populates nested project directory state after opening", async () => {
    const { result } = renderHook(() =>
      useProjectWorkspace(vi.fn(), {
        onProjectPathChange: vi.fn(),
        onExpandedPathsChange: vi.fn(),
        showHiddenFiles: true,
        fileFilterMode: "all",
        restoreExpandedFolders: true,
        savedExpandedPaths: ["/tmp/project/queries"],
      }),
    );

    await act(async () => {
      await result.current.openProjectAtPath("/tmp/project", "project");
    });

    await waitFor(() => {
      expect(result.current.projectTreeState["/tmp/project/queries"]?.loaded).toBe(true);
    });

    expect(mockReadProjectTree).toHaveBeenCalledWith("/tmp/project", {
      showHiddenFiles: true,
      fileFilterMode: "all",
    });
    expect(result.current.projectTreeState["/tmp/project/queries"]).toMatchObject({
      expanded: true,
      children: [
        {
          name: "orders.sql",
          path: "/tmp/project/queries/orders.sql",
          kind: "file",
        },
      ],
    });
  });
});
