import { describe, expect, it } from "vitest";

import {
  commitToolWindowWidth,
  createDefaultToolWindowLayout,
  DEFAULT_TOOL_WINDOW_DEFAULTS,
  getActiveToolWindowIdForSide,
  getToolWindowSide,
  moveToolWindow,
  normalizeToolWindowLayoutState,
  openToolWindow,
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
      openIds: ["databaseSchemas"],
    });
  });
});
