import { describe, expect, it } from "vitest";

import {
  commitToolWindowWidth,
  createDefaultToolWindowLayout,
  createFloatingToolWindowModal,
  DEFAULT_TOOL_WINDOW_DEFAULTS,
  dockFloatingToolWindowModal,
  getActiveToolWindowIdForSide,
  getToolWindowSide,
  moveToolWindow,
  moveToolWindowToFloatingModal,
  normalizeToolWindowLayoutState,
  openToolWindow,
  reorderToolWindowTab,
  resizeFloatingToolWindowModal,
  toggleToolWindow,
} from "../lib/toolWindows";

describe("tool window layout helpers", () => {
  it("creates the default multi-window layout", () => {
    expect(createDefaultToolWindowLayout()).toEqual({
      leftDock: {
        activeId: "projectFiles",
        order: ["projectFiles", "databaseSchemas", "searchResults"],
        width: undefined,
      },
      rightDock: {
        activeId: undefined,
        order: ["queryHistory", "snippets", "diagnosticsLogs", "storedVariables"],
        width: undefined,
      },
      floatingModals: [],
      openIds: ["projectFiles", "databaseSchemas"],
    });
  });

  it("moves the project-files window to the right dock and keeps both open", () => {
    const layout = moveToolWindow(
      createDefaultToolWindowLayout(),
      "projectFiles",
      "right",
    );

    expect(getToolWindowSide(layout, "projectFiles")).toBe("right");
    expect(getActiveToolWindowIdForSide(layout, "right")).toBe("projectFiles");
    expect(layout.openIds).toEqual(["projectFiles", "databaseSchemas"]);
    expect(layout.rightDock.width).toBeUndefined();
  });

  it("reopens a closed tool window on its dock", () => {
    const hidden = toggleToolWindow(createDefaultToolWindowLayout(), "databaseSchemas");
    const reopened = openToolWindow(hidden, "databaseSchemas");

    expect(hidden.openIds).toEqual(["projectFiles"]);
    expect(reopened.openIds).toEqual(["projectFiles", "databaseSchemas"]);
    expect(getActiveToolWindowIdForSide(reopened, "left")).toBe("databaseSchemas");
  });

  it("persists a committed width for the whole dock", () => {
    const layout = commitToolWindowWidth(
      createDefaultToolWindowLayout(),
      "databaseSchemas",
      "left",
      412,
    );

    expect(layout.leftDock.width).toBe(412);
  });

  it("preserves the dock width when switching tools", () => {
    const resized = commitToolWindowWidth(
      createDefaultToolWindowLayout(),
      "projectFiles",
      "left",
      412,
    );
    const switched = {
      ...resized,
      leftDock: {
        ...resized.leftDock,
        activeId: "databaseSchemas" as const,
      },
    };

    expect(switched.leftDock.width).toBe(412);
  });

  it("carries a source width when moving into an un-sized dock", () => {
    const resized = commitToolWindowWidth(
      createDefaultToolWindowLayout(),
      "projectFiles",
      "left",
      412,
    );
    const moved = moveToolWindow(resized, "projectFiles", "right");

    expect(moved.rightDock.width).toBe(412);
    expect(moved.leftDock.width).toBe(412);
  });

  it("migrates legacy navigator state and ignores unknown ids", () => {
    const layout = normalizeToolWindowLayoutState({
      leftDock: {
        activeId: "missing",
        order: ["navigator", "missing"],
        widths: {
          navigator: 999,
          missing: 120,
        },
      },
      openIds: ["missing"],
    });

    expect(layout).toEqual({
      leftDock: {
        activeId: undefined,
        order: ["projectFiles", "databaseSchemas", "searchResults"],
        width: undefined,
      },
      rightDock: {
        activeId: undefined,
        order: ["queryHistory", "snippets", "diagnosticsLogs", "storedVariables"],
        width: undefined,
      },
      floatingModals: [],
      openIds: [],
    });
  });

  it("creates a fresh layout from configured startup defaults", () => {
    expect(
      createDefaultToolWindowLayout({
        ...DEFAULT_TOOL_WINDOW_DEFAULTS,
        projectFiles: {
          openOnStartup: false,
          defaultSide: "right",
        },
        databaseSchemas: {
          openOnStartup: true,
          defaultSide: "left",
        },
        searchResults: {
          openOnStartup: false,
          defaultSide: "left",
        },
        queryHistory: {
          openOnStartup: false,
          defaultSide: "right",
        },
        snippets: {
          openOnStartup: false,
          defaultSide: "right",
        },
        diagnosticsLogs: {
          openOnStartup: false,
          defaultSide: "right",
        },
        storedVariables: {
          openOnStartup: false,
          defaultSide: "right",
        },
      }),
    ).toEqual({
      leftDock: {
        activeId: "databaseSchemas",
        order: ["databaseSchemas", "searchResults"],
        width: undefined,
      },
      rightDock: {
        activeId: undefined,
        order: [
          "projectFiles",
          "queryHistory",
          "snippets",
          "diagnosticsLogs",
          "storedVariables",
        ],
        width: undefined,
      },
      floatingModals: [],
      openIds: ["databaseSchemas"],
    });
  });

  it("creates a floating modal and removes the tool from dock orders", () => {
    const layout = createFloatingToolWindowModal(
      createDefaultToolWindowLayout(),
      "projectFiles",
      "float-1",
      { x: 40, y: 50, width: 420, height: 360 },
    );

    expect(layout.leftDock.order).not.toContain("projectFiles");
    expect(layout.floatingModals).toEqual([
      {
        id: "float-1",
        activeId: "projectFiles",
        order: ["projectFiles"],
        x: 40,
        y: 50,
        width: 420,
        height: 360,
        zIndex: 1,
      },
    ]);
    expect(layout.openIds).toContain("projectFiles");
  });

  it("groups another tool window into an existing floating modal", () => {
    const floated = createFloatingToolWindowModal(
      createDefaultToolWindowLayout(),
      "projectFiles",
      "float-1",
    );
    const grouped = moveToolWindowToFloatingModal(
      floated,
      "databaseSchemas",
      "float-1",
    );

    expect(grouped.leftDock.order).not.toContain("databaseSchemas");
    expect(grouped.floatingModals[0]).toMatchObject({
      id: "float-1",
      activeId: "databaseSchemas",
      order: ["projectFiles", "databaseSchemas"],
    });
  });

  it("docks all visible floating modal tabs into the target dock in order", () => {
    const floated = moveToolWindowToFloatingModal(
      createFloatingToolWindowModal(
        createDefaultToolWindowLayout(),
        "projectFiles",
        "float-1",
      ),
      "databaseSchemas",
      "float-1",
    );
    const docked = dockFloatingToolWindowModal(floated, "float-1", "right");

    expect(docked.floatingModals).toEqual([]);
    expect(docked.rightDock.order.slice(-2)).toEqual([
      "projectFiles",
      "databaseSchemas",
    ]);
    expect(docked.rightDock.activeId).toBe("databaseSchemas");
  });

  it("reorders a docked tool window tab before another tab and activates it", () => {
    const layout = reorderToolWindowTab(
      createDefaultToolWindowLayout(),
      { kind: "dock", side: "left" },
      "databaseSchemas",
      "projectFiles",
      "before",
    );

    expect(layout.leftDock.order).toEqual([
      "databaseSchemas",
      "projectFiles",
      "searchResults",
    ]);
    expect(layout.leftDock.activeId).toBe("databaseSchemas");
  });

  it("reorders a docked tool window tab after another tab while preserving hidden ids", () => {
    const layout = reorderToolWindowTab(
      {
        ...createDefaultToolWindowLayout(),
        leftDock: {
          order: ["projectFiles", "searchResults", "databaseSchemas"],
          activeId: "projectFiles",
        },
        openIds: ["projectFiles", "databaseSchemas"],
      },
      { kind: "dock", side: "left" },
      "projectFiles",
      "databaseSchemas",
      "after",
    );

    expect(layout.leftDock.order).toEqual([
      "searchResults",
      "databaseSchemas",
      "projectFiles",
    ]);
    expect(layout.leftDock.activeId).toBe("projectFiles");
  });

  it("reorders a floating modal tool window tab and activates it", () => {
    const floated = moveToolWindowToFloatingModal(
      createFloatingToolWindowModal(
        createDefaultToolWindowLayout(),
        "projectFiles",
        "float-1",
      ),
      "databaseSchemas",
      "float-1",
    );
    const layout = reorderToolWindowTab(
      floated,
      { kind: "floating", modalId: "float-1" },
      "databaseSchemas",
      "projectFiles",
      "before",
    );

    expect(layout.floatingModals[0]).toMatchObject({
      activeId: "databaseSchemas",
      order: ["databaseSchemas", "projectFiles"],
    });
  });

  it("ignores invalid and no-op reorder requests", () => {
    const layout = createDefaultToolWindowLayout();

    expect(
      reorderToolWindowTab(
        layout,
        { kind: "dock", side: "right" },
        "projectFiles",
        "databaseSchemas",
        "before",
      ),
    ).toBe(layout);
    expect(
      reorderToolWindowTab(
        layout,
        { kind: "dock", side: "left" },
        "projectFiles",
        "projectFiles",
        "before",
      ),
    ).toBe(layout);
    expect(
      reorderToolWindowTab(
        layout,
        { kind: "floating", modalId: "missing" },
        "projectFiles",
        "databaseSchemas",
        "after",
      ),
    ).toBe(layout);
  });

  it("normalizes malformed floating modal state", () => {
    const layout = normalizeToolWindowLayoutState({
      leftDock: {
        order: ["projectFiles"],
      },
      rightDock: {
        order: [],
      },
      floatingModals: [
        {
          id: "float-1",
          activeId: "projectFiles",
          order: ["projectFiles", "databaseSchemas", "missing"],
          x: -12,
          y: 20.4,
          width: 9999,
          height: 20,
          zIndex: 3,
        },
        {
          id: "float-1",
          order: ["queryHistory"],
        },
        {
          id: "empty",
          order: ["snippets"],
        },
      ],
      openIds: ["projectFiles", "databaseSchemas"],
    });

    expect(layout.floatingModals).toEqual([
      {
        id: "float-1",
        activeId: "databaseSchemas",
        order: ["databaseSchemas"],
        x: 0,
        y: 20,
        width: 960,
        height: 180,
        zIndex: 3,
      },
    ]);
    expect(layout.leftDock.order).toContain("projectFiles");
  });

  it("clamps floating modal resize geometry", () => {
    const floated = createFloatingToolWindowModal(
      createDefaultToolWindowLayout(),
      "projectFiles",
      "float-1",
    );
    const resized = resizeFloatingToolWindowModal(floated, "float-1", {
      x: -10,
      y: 15,
      width: 40,
      height: 2000,
    });

    expect(resized.floatingModals[0]).toMatchObject({
      x: 0,
      y: 15,
      width: 260,
      height: 900,
    });
  });
});
