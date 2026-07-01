// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-opener", () => ({
  revealItemInDir: vi.fn(),
}));

import {
  ProjectBrowser,
  clampContextMenuPosition,
} from "../components/ProjectBrowser";
import type { ProjectTreeNodeState } from "../hooks/useProjectWorkspace";

const treeState: Record<string, ProjectTreeNodeState> = {
  "/tmp/project": {
    expanded: true,
    loaded: true,
    loading: false,
    children: [
      { name: "queries", path: "/tmp/project/queries", kind: "directory" },
      { name: "orders.sql", path: "/tmp/project/orders.sql", kind: "file" },
    ],
  },
  "/tmp/project/queries": {
    expanded: true,
    loaded: true,
    loading: false,
    children: [
      {
        name: "nested.cypher",
        path: "/tmp/project/queries/nested.cypher",
        kind: "file",
      },
    ],
  },
};

describe("ProjectBrowser", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders project entries as an icon tree without kind text badges", () => {
    const { container } = renderProjectBrowser();

    expect(screen.getAllByLabelText("Folder").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("File").length).toBeGreaterThan(0);
    expect(screen.queryByText(/^dir$/i)).toBeNull();
    expect(screen.queryByText(/^file$/i)).toBeNull();
    expect(container.querySelector(".border-l-2")).not.toBeNull();
    expect(container.querySelector(".border-t-2")).not.toBeNull();
  });

  it("keeps the path as a sibling below the header action group", () => {
    const { container } = renderProjectBrowser();
    const path = screen.getAllByText("/tmp/project")[0]!;

    expect(path).toBeDefined();
    expect(path.classList.contains("col-span-2")).toBe(true);
    expect(path.classList.contains("truncate")).toBe(true);
    expect(container.querySelector("h3")?.textContent).toBe("project");
  });

  it("opens context menu actions for files", () => {
    const { container } = renderProjectBrowser();

    fireEvent.contextMenu(
      within(container).getByRole("button", { name: /orders\.sql/i }),
    );

    expect(screen.getByRole("menuitem", { name: "Open" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Rename File" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Duplicate File" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Delete File" })).toBeTruthy();
  });

  it("clamps context menu placement inside the viewport", () => {
    vi.stubGlobal("innerWidth", 320);
    vi.stubGlobal("innerHeight", 240);

    expect(clampContextMenuPosition(300, 230, 160, 120)).toEqual({
      left: 152,
      top: 112,
    });
  });
});

function renderProjectBrowser() {
  return render(
    <ProjectBrowser
      project={{ rootPath: "/tmp/project", name: "project" }}
      treeState={treeState}
      onOpenProject={vi.fn()}
      onCloseProject={vi.fn()}
      onRefreshProject={vi.fn()}
      onToggleNode={vi.fn()}
      onOpenFile={vi.fn()}
      onCreateFile={vi.fn()}
      onCreateFolder={vi.fn()}
      onRenameEntry={vi.fn()}
      onDuplicateEntry={vi.fn()}
      onDeleteEntry={vi.fn()}
    />,
  );
}
