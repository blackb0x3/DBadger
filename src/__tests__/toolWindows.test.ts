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
        widths: {
          projectFiles: 280,
          databaseSchemas: 320,
          searchResults: 340,
        },
      },
      rightDock: {
        activeId: undefined,
        order: [],
        widths: {},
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
    expect(layout.rightDock.widths.projectFiles).toBe(280);
  });

  it("reopens a closed tool window on its dock", () => {
    const hidden = toggleToolWindow(createDefaultToolWindowLayout(), "databaseSchemas");
    const reopened = openToolWindow(hidden, "databaseSchemas");

    expect(hidden.openIds).toEqual(["projectFiles"]);
    expect(reopened.openIds).toEqual(["projectFiles", "databaseSchemas"]);
    expect(getActiveToolWindowIdForSide(reopened, "left")).toBe("databaseSchemas");
  });

  it("persists committed widths in pixels", () => {
    const layout = commitToolWindowWidth(
      createDefaultToolWindowLayout(),
      "databaseSchemas",
      "left",
      412,
    );

    expect(layout.leftDock.widths.databaseSchemas).toBe(412);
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
        widths: {
          projectFiles: 640,
          databaseSchemas: 640,
          searchResults: 340,
        },
      },
      rightDock: {
        activeId: undefined,
        order: [],
        widths: {},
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
      }),
    ).toEqual({
      leftDock: {
        activeId: "databaseSchemas",
        order: ["databaseSchemas", "searchResults"],
        widths: {
          databaseSchemas: 320,
          searchResults: 340,
        },
      },
      rightDock: {
        activeId: undefined,
        order: ["projectFiles"],
        widths: {
          projectFiles: 280,
        },
      },
      openIds: ["databaseSchemas"],
    });
  });
});
