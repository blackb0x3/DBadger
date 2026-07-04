// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ToolWindowFloatingLayer } from "../components/ToolWindowFloatingLayer";
import type { ToolWindowRenderContext } from "../lib/toolWindows";
import type { ToolWindowLayoutState } from "../types";

vi.mock("../lib/toolWindows", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/toolWindows")>();
  const makeDefinition = (id: string, title: string) => ({
    id,
    title,
    minWidth: 220,
    defaultWidth: 320,
    component: () => <div>{title} body</div>,
    getProps: () => ({}),
  });

  return {
    ...actual,
    TOOL_WINDOW_REGISTRY: {
      projectFiles: makeDefinition("projectFiles", "Project files"),
      databaseSchemas: makeDefinition("databaseSchemas", "Database schemas"),
      searchResults: makeDefinition("searchResults", "Find + Replace"),
      queryHistory: makeDefinition("queryHistory", "Query History"),
      snippets: makeDefinition("snippets", "Snippets"),
      diagnosticsLogs: makeDefinition("diagnosticsLogs", "Diagnostics Logs"),
      storedVariables: makeDefinition("storedVariables", "Stored Variables"),
    },
  };
});

const baseLayout: ToolWindowLayoutState = {
  leftDock: { order: [] },
  rightDock: { order: [] },
  floatingModals: [
    {
      id: "float-1",
      activeId: "projectFiles",
      order: ["projectFiles", "databaseSchemas"],
      x: 80,
      y: 90,
      width: 360,
      height: 320,
      zIndex: 1,
    },
    {
      id: "float-2",
      activeId: "queryHistory",
      order: ["queryHistory"],
      x: 480,
      y: 120,
      width: 340,
      height: 300,
      zIndex: 2,
    },
  ],
  openIds: ["projectFiles", "databaseSchemas", "queryHistory"],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ToolWindowFloatingLayer", () => {
  it("renders multiple independent floating modals", () => {
    mockLayerRect();

    const view = renderLayer();

    expect(view.container.firstElementChild?.classList.contains("z-40")).toBe(true);
    expect(screen.getByText("Project files body")).toBeTruthy();
    expect(screen.getByText("Query History body")).toBeTruthy();
  });

  it("commits modal movement on pointer up", () => {
    mockLayerRect();
    const onMove = vi.fn();
    renderLayer({ onMove });

    fireEvent.pointerDown(screen.getAllByText("Project files")[0]!, {
      button: 0,
      clientX: 100,
      clientY: 110,
    });
    fireEvent.pointerMove(window, { clientX: 160, clientY: 170 });
    fireEvent.pointerUp(window, { clientX: 160, clientY: 170 });

    expect(onMove).toHaveBeenCalledWith("float-1", 140, 150);
    expect(getModal("float-1").style.left).toBe("140px");
    expect(getModal("float-1").style.top).toBe("150px");
  });

  it("shows an edge drop zone and docks on release within the threshold", () => {
    mockLayerRect();
    const onDock = vi.fn();
    renderLayer({ onDock });

    fireEvent.pointerDown(screen.getAllByText("Project files")[0]!, {
      button: 0,
      clientX: 100,
      clientY: 110,
    });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 170 });

    expect(screen.getByTestId("floating-left-dock-zone")).toBeTruthy();

    fireEvent.pointerUp(window, { clientX: 20, clientY: 170 });

    expect(onDock).toHaveBeenCalledWith("float-1", "left");
    expect(getModal("float-1").style.left).toBe("0px");
  });

  it("commits bottom-right resize on pointer up", () => {
    mockLayerRect();
    const onResize = vi.fn();
    renderLayer({ onResize });

    fireEvent.pointerDown(screen.getAllByLabelText("Resize bottom right corner")[0]!, {
      button: 0,
      clientX: 440,
      clientY: 410,
    });
    fireEvent.pointerMove(window, { clientX: 500, clientY: 470 });
    fireEvent.pointerUp(window, { clientX: 500, clientY: 470 });

    expect(onResize).toHaveBeenCalledWith("float-1", {
      x: 80,
      y: 90,
      width: 420,
      height: 380,
    });
    expect(getModal("float-1").style.width).toBe("420px");
    expect(getModal("float-1").style.height).toBe("380px");
  });
});

function renderLayer(overrides?: Partial<Parameters<typeof ToolWindowFloatingLayer>[0]>) {
  return render(
    <ToolWindowFloatingLayer
      layout={baseLayout}
      context={{} as ToolWindowRenderContext}
      onClose={vi.fn()}
      onSelect={vi.fn()}
      onMove={vi.fn()}
      onResize={vi.fn()}
      onRaise={vi.fn()}
      onDock={vi.fn()}
      onTabPointerDown={vi.fn()}
      {...overrides}
    />,
  );
}

function mockLayerRect() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function getBoundingClientRect(this: HTMLElement) {
      if (this.hasAttribute("data-tool-window-floating-layer")) {
        return makeRect(0, 0, 1000, 800);
      }

      return makeRect(0, 0, 100, 40);
    },
  );
}

function getModal(modalId: string) {
  const element = document.querySelector<HTMLElement>(
    `[data-tool-window-floating-modal-id="${modalId}"]`,
  );

  if (!element) {
    throw new Error(`Expected floating modal ${modalId} to exist`);
  }

  return element;
}

function makeRect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  };
}
