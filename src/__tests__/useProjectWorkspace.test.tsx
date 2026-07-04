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

vi.mock("../lib/ipc", () => ({
  invokeAllowProjectMetadataFiles: vi.fn(),
}));

import { exists } from "@tauri-apps/plugin-fs";
import { invokeAllowProjectMetadataFiles } from "../lib/ipc";
import { readProjectTree } from "../lib/projectFiles";
import { useProjectWorkspace } from "../hooks/useProjectWorkspace";

const mockExists = vi.mocked(exists);
const mockInvokeAllowProjectMetadataFiles = vi.mocked(
  invokeAllowProjectMetadataFiles,
);
const mockReadProjectTree = vi.mocked(readProjectTree);

describe("useProjectWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExists.mockResolvedValue(true);
    mockInvokeAllowProjectMetadataFiles.mockResolvedValue(undefined);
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
    expect(mockInvokeAllowProjectMetadataFiles).toHaveBeenCalledWith("/tmp/project");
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

  it("does not expose an opened project when metadata scoping fails", async () => {
    mockInvokeAllowProjectMetadataFiles.mockRejectedValue("forbidden metadata file");
    const pushToast = vi.fn();
    const onProjectPathChange = vi.fn();
    const onProjectOpened = vi.fn();
    const { result } = renderHook(() =>
      useProjectWorkspace(pushToast, {
        onProjectPathChange,
        onExpandedPathsChange: vi.fn(),
        onProjectOpened,
        showHiddenFiles: true,
        fileFilterMode: "all",
        restoreExpandedFolders: true,
        savedExpandedPaths: [],
      }),
    );

    await act(async () => {
      await expect(
        result.current.openProjectAtPath("/tmp/project", "project"),
      ).resolves.toBe(false);
    });

    expect(result.current.activeProject).toBeUndefined();
    expect(result.current.projectTreeState).toEqual({});
    expect(onProjectPathChange).not.toHaveBeenCalled();
    expect(onProjectOpened).not.toHaveBeenCalled();
    expect(pushToast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        title: "Could not open project",
      }),
    );
  });
});
