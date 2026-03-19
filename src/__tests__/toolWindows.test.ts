import { describe, expect, it } from "vitest";

import {
  commitToolWindowWidth,
  createDefaultToolWindowLayout,
  getActiveToolWindowIdForSide,
  getToolWindowSide,
  moveToolWindow,
  normalizeToolWindowLayoutState,
  openToolWindow,
  toggleToolWindow,
} from "../lib/toolWindows";

describe("tool window layout helpers", () => {
  it("creates the default navigator layout", () => {
    expect(createDefaultToolWindowLayout()).toEqual({
      leftDock: {
        activeId: "navigator",
        order: ["navigator"],
        widths: {
          navigator: 280,
        },
      },
      rightDock: {
        activeId: undefined,
        order: [],
        widths: {},
      },
      openIds: ["navigator"],
    });
  });

  it("moves navigator to the right dock and keeps it open", () => {
    const layout = moveToolWindow(createDefaultToolWindowLayout(), "navigator", "right");

    expect(getToolWindowSide(layout, "navigator")).toBe("right");
    expect(getActiveToolWindowIdForSide(layout, "right")).toBe("navigator");
    expect(layout.openIds).toEqual(["navigator"]);
    expect(layout.rightDock.widths.navigator).toBe(280);
  });

  it("reopens a closed tool window on its dock", () => {
    const hidden = toggleToolWindow(createDefaultToolWindowLayout(), "navigator");
    const reopened = openToolWindow(hidden, "navigator");

    expect(hidden.openIds).toEqual([]);
    expect(reopened.openIds).toEqual(["navigator"]);
    expect(getActiveToolWindowIdForSide(reopened, "left")).toBe("navigator");
  });

  it("persists committed widths in pixels", () => {
    const layout = commitToolWindowWidth(
      createDefaultToolWindowLayout(),
      "navigator",
      "left",
      412,
    );

    expect(layout.leftDock.widths.navigator).toBe(412);
  });

  it("normalizes invalid state and ignores unknown ids", () => {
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
        order: ["navigator"],
        widths: {
          navigator: 640,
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
});
