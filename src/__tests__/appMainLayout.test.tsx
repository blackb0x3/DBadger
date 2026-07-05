// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppMainLayout } from "../components/AppMainLayout";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type {
  AppSettings,
  ConnectionConfig,
  QueryTab,
  ToolWindowId,
  ToolWindowTabDragSource,
} from "../types";
import type { ToolWindowRenderContext } from "../lib/toolWindows";

vi.mock("../components/QueryTabs", () => ({
  QueryTabs: () => <div data-testid="query-tabs" />,
}));

vi.mock("../components/ResultsPanel", () => ({
  ResultsPanel: () => <div data-testid="results-panel" />,
}));

vi.mock("../components/SplitPane", () => ({
  SplitPane: ({ children }: { children: [ReactNode, ReactNode] }) => (
    <div>{children}</div>
  ),
}));

vi.mock("../components/ToolWindowHost", () => ({
  ToolWindowHost: ({
    side,
    onTabPointerDown,
  }: {
    side: "left" | "right";
    onTabPointerDown: (
      source: ToolWindowTabDragSource,
      id: ToolWindowId,
      event: ReactPointerEvent<HTMLButtonElement>,
    ) => void;
  }) =>
    side === "left" ? (
      <div data-testid="mock-source-dock" data-tool-window-group="dock">
        <div data-testid="mock-source-tab-strip" data-tool-window-tab-strip>
          <button
            type="button"
            data-testid="mock-project-files-tab"
            data-tool-window-tab-id="projectFiles"
            onPointerDown={(event) =>
              onTabPointerDown({ kind: "dock", side }, "projectFiles", event)
            }
          >
            Project files
          </button>
          <button
            type="button"
            data-testid="mock-database-schemas-tab"
            data-tool-window-tab-id="databaseSchemas"
            onPointerDown={(event) =>
              onTabPointerDown({ kind: "dock", side }, "databaseSchemas", event)
            }
          >
            Database schemas
          </button>
        </div>
      </div>
    ) : null,
}));

vi.mock("../components/ToolWindowFloatingLayer", () => ({
  ToolWindowFloatingLayer: ({
    onTabPointerDown,
  }: {
    onTabPointerDown: (
      source: ToolWindowTabDragSource,
      id: ToolWindowId,
      event: ReactPointerEvent<HTMLButtonElement>,
    ) => void;
  }) => (
    <div
      data-testid="mock-floating-modal"
      data-tool-window-group="floating"
      data-tool-window-floating-modal-id="float-1"
    >
      <div data-testid="mock-floating-tab-strip" data-tool-window-tab-strip>
        <button
          type="button"
          data-testid="mock-query-history-tab"
          data-tool-window-tab-id="queryHistory"
          onPointerDown={(event) =>
            onTabPointerDown(
              { kind: "floating", modalId: "float-1" },
              "queryHistory",
              event,
            )
          }
        >
          Query History
        </button>
        <button
          type="button"
          data-testid="mock-snippets-tab"
          data-tool-window-tab-id="snippets"
          onPointerDown={(event) =>
            onTabPointerDown(
              { kind: "floating", modalId: "float-1" },
              "snippets",
              event,
            )
          }
        >
          Snippets
        </button>
      </div>
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const settings: AppSettings = {
  ...DEFAULT_APP_SETTINGS,
  layout: {
    ...DEFAULT_APP_SETTINGS.layout,
    toolWindows: {
      leftDock: { order: [] },
      rightDock: { order: [] },
      floatingModals: [],
      openIds: [],
    },
  },
};

const connection: ConnectionConfig = {
  id: "conn-1",
  name: "Pwinty - Test",
  kind: "azuresql",
  server: "pwinty.database.windows.net",
  port: 1433,
  database: "app",
  encrypt: true,
  trustServerCertificate: false,
  schemaVisibility: "dboOnly",
  auth: {
    mode: "sql",
    username: "sqladmin",
    password: "",
  },
};

const firstTab: QueryTab = {
  id: "tab-1",
  title: "Orders query",
  connectionId: connection.id,
  query: "select 1;",
  source: { kind: "scratchpad" },
};

const secondTab: QueryTab = {
  id: "tab-2",
  title: "Invoice audit",
  connectionId: connection.id,
  query: "select 2;",
  source: { kind: "scratchpad" },
};

interface LayoutNodeOptions {
  onOpenSettings?: Parameters<typeof AppMainLayout>[0]["onOpenSettings"];
  onReloadApp?: Parameters<typeof AppMainLayout>[0]["onReloadApp"];
  onCreateFloatingToolWindow?: Parameters<typeof AppMainLayout>[0]["onCreateFloatingToolWindow"];
  onMoveToolWindow?: Parameters<typeof AppMainLayout>[0]["onMoveToolWindow"];
  onMoveToolWindowToFloatingModal?: Parameters<typeof AppMainLayout>[0]["onMoveToolWindowToFloatingModal"];
  onReorderToolWindowTab?: Parameters<typeof AppMainLayout>[0]["onReorderToolWindowTab"];
}

function layoutNode(activeQueryTab: QueryTab, options: LayoutNodeOptions = {}) {
  return (
    <AppMainLayout
      appMenu={<button type="button">Menu</button>}
      isAppMenuOpen={false}
      activeQueryTab={activeQueryTab}
      activeQueryTabConnection={connection}
      dirtyFileCount={0}
      loadingConnections={false}
      settings={settings}
      toolWindowContext={{} as ToolWindowRenderContext}
      queryTabsProps={{
        tabs: [firstTab, secondTab],
        activeTabId: activeQueryTab.id,
        connections: [connection],
        onSelectTab: vi.fn(),
        onAddTab: vi.fn(),
        onCloseTab: vi.fn(async () => true),
        onUpdateTab: vi.fn(),
        onRun: vi.fn(),
        onCancel: vi.fn(),
        running: false,
        editorSettings: DEFAULT_APP_SETTINGS.editor,
        editorColorScheme: DEFAULT_APP_SETTINGS.appearance.editorColorScheme,
        onLoadSchema: vi.fn(async () => []),
      }}
      resultsPanelProps={{
        running: false,
        showColumnTypes: DEFAULT_APP_SETTINGS.results.showColumnTypes,
        showRowNumbers: DEFAULT_APP_SETTINGS.results.showRowNumbers,
        settings: DEFAULT_APP_SETTINGS,
      }}
      onOpenSettings={options.onOpenSettings ?? vi.fn()}
      onReloadApp={options.onReloadApp ?? vi.fn()}
      onCloseToolWindow={vi.fn()}
      onSelectToolWindow={vi.fn()}
      onSelectFloatingToolWindow={vi.fn()}
      onToolWindowWidthCommit={vi.fn()}
      onMoveToolWindow={options.onMoveToolWindow ?? vi.fn()}
      onCreateFloatingToolWindow={options.onCreateFloatingToolWindow ?? vi.fn()}
      onMoveToolWindowToFloatingModal={
        options.onMoveToolWindowToFloatingModal ?? vi.fn()
      }
      onReorderToolWindowTab={options.onReorderToolWindowTab ?? vi.fn()}
      onMoveFloatingToolWindowModal={vi.fn()}
      onResizeFloatingToolWindowModal={vi.fn()}
      onRaiseFloatingToolWindowModal={vi.fn()}
      onDockFloatingToolWindowModal={vi.fn()}
      onEditorResultsRatioCommit={vi.fn()}
    />
  );
}

describe("AppMainLayout", () => {
  it("renders the selected query tab title in the header", () => {
    const view = render(layoutNode(firstTab));

    expect(view.getByText("Orders query")).toBeTruthy();
    expect(view.getByText("Azure SQL")).toBeTruthy();
    expect(view.queryByText("Pwinty - Test")).toBeNull();
  });

  it("updates the header when the selected query tab changes", () => {
    const view = render(layoutNode(firstTab));

    view.rerender(layoutNode(secondTab));

    expect(view.queryByText("Orders query")).toBeNull();
    expect(view.getByText("Invoice audit")).toBeTruthy();
  });

  it("opens settings and requests reload from the header controls", () => {
    const onOpenSettings = vi.fn();
    const onReloadApp = vi.fn();
    render(layoutNode(firstTab, { onOpenSettings, onReloadApp }));

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));

    expect(onOpenSettings).toHaveBeenCalledOnce();
    expect(onReloadApp).toHaveBeenCalledOnce();
  });

  it("does not show tab drag feedback before the movement threshold", () => {
    mockDragGeometry();
    render(layoutNode(firstTab));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 34, clientY: 84 });

    expect(screen.queryByTestId("tool-window-tab-drag-overlay")).toBeNull();
  });

  it("shows a cursor ghost and source cancel zone after the movement threshold", () => {
    mockDragGeometry();
    render(layoutNode(firstTab));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 90, clientY: 120 });

    const ghost = screen.getByTestId("tool-window-tab-drag-ghost");

    expect(ghost.textContent).toContain("Project files");
    expect(ghost.textContent).toContain("Return to current window");
    expect(ghost.style.left).toBe("80px");
    expect(ghost.style.top).toBe("100px");
    expect(screen.getByTestId("tool-window-tab-drag-source-zone")).toBeTruthy();
  });

  it("highlights an existing floating modal and groups the tab on drop", () => {
    mockDragGeometry();
    const onMoveToolWindowToFloatingModal = vi.fn();
    render(layoutNode(firstTab, { onMoveToolWindowToFloatingModal }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 540, clientY: 160 });

    expect(screen.getByTestId("tool-window-tab-drag-target-zone")).toBeTruthy();
    expect(screen.getByTestId("tool-window-tab-drag-ghost").textContent).toContain(
      "Group with window",
    );

    fireEvent.pointerUp(window, { clientX: 540, clientY: 160 });

    expect(onMoveToolWindowToFloatingModal).toHaveBeenCalledWith(
      "projectFiles",
      "float-1",
    );
  });

  it("shows an insertion marker when dragging over a tab in the same dock", () => {
    mockDragGeometry();
    const onReorderToolWindowTab = vi.fn();
    render(layoutNode(firstTab, { onReorderToolWindowTab }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 190, clientY: 82 });

    expect(screen.getByTestId("tool-window-tab-drag-insertion-marker")).toBeTruthy();
    expect(screen.getByTestId("tool-window-tab-drag-ghost").textContent).toContain(
      "Reorder tab",
    );

    fireEvent.pointerUp(window, { clientX: 190, clientY: 82 });

    expect(onReorderToolWindowTab).toHaveBeenCalledWith(
      { kind: "dock", side: "left" },
      "projectFiles",
      "databaseSchemas",
      "after",
    );
  });

  it("shows an insertion marker when dragging over a tab in the same floating modal", () => {
    mockDragGeometry();
    const onReorderToolWindowTab = vi.fn();
    render(layoutNode(firstTab, { onReorderToolWindowTab }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Query History" }), {
      button: 0,
      clientX: 540,
      clientY: 160,
    });
    fireEvent.pointerMove(window, { clientX: 650, clientY: 160 });

    expect(screen.getByTestId("tool-window-tab-drag-insertion-marker")).toBeTruthy();

    fireEvent.pointerUp(window, { clientX: 650, clientY: 160 });

    expect(onReorderToolWindowTab).toHaveBeenCalledWith(
      { kind: "floating", modalId: "float-1" },
      "queryHistory",
      "snippets",
      "before",
    );
  });

  it("reorders to the left edge of the current left dock tab strip", () => {
    mockDragGeometry();
    const onReorderToolWindowTab = vi.fn();
    render(layoutNode(firstTab, { onReorderToolWindowTab }));

    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Database schemas" }),
      {
        button: 0,
        clientX: 170,
        clientY: 82,
      },
    );
    fireEvent.pointerMove(window, { clientX: 16, clientY: 82 });

    expect(screen.getByTestId("tool-window-tab-drag-insertion-marker")).toBeTruthy();
    expect(screen.getByTestId("tool-window-tab-drag-ghost").textContent).toContain(
      "Reorder tab",
    );

    fireEvent.pointerUp(window, { clientX: 16, clientY: 82 });

    expect(onReorderToolWindowTab).toHaveBeenCalledWith(
      { kind: "dock", side: "left" },
      "databaseSchemas",
      "projectFiles",
      "before",
    );
  });

  it("reorders to the empty right side of a wide floating modal tab strip", () => {
    mockDragGeometry();
    const onReorderToolWindowTab = vi.fn();
    render(layoutNode(firstTab, { onReorderToolWindowTab }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Query History" }), {
      button: 0,
      clientX: 540,
      clientY: 160,
    });
    fireEvent.pointerMove(window, { clientX: 840, clientY: 160 });

    expect(screen.getByTestId("tool-window-tab-drag-insertion-marker")).toBeTruthy();
    expect(screen.getByTestId("tool-window-tab-drag-ghost").textContent).toContain(
      "Reorder tab",
    );

    fireEvent.pointerUp(window, { clientX: 840, clientY: 160 });

    expect(onReorderToolWindowTab).toHaveBeenCalledWith(
      { kind: "floating", modalId: "float-1" },
      "queryHistory",
      "snippets",
      "after",
    );
  });

  it("shows side dock targets and moves a docked tab to the opposite side", () => {
    mockDragGeometry();
    const onMoveToolWindow = vi.fn();
    render(layoutNode(firstTab, { onMoveToolWindow }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 990, clientY: 180 });

    expect(screen.getByTestId("tool-window-tab-drag-right-dock-zone")).toBeTruthy();
    expect(screen.getByTestId("tool-window-tab-drag-ghost").textContent).toContain(
      "Move to right pane",
    );

    fireEvent.pointerUp(window, { clientX: 990, clientY: 180 });

    expect(onMoveToolWindow).toHaveBeenCalledWith("projectFiles", "right");
  });

  it("does not move a docked tab when dropped on its current side dock zone", () => {
    mockDragGeometry();
    const onCreateFloatingToolWindow = vi.fn();
    const onMoveToolWindow = vi.fn();
    const onMoveToolWindowToFloatingModal = vi.fn();
    render(
      layoutNode(firstTab, {
        onCreateFloatingToolWindow,
        onMoveToolWindow,
        onMoveToolWindowToFloatingModal,
      }),
    );

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 180 });

    expect(screen.getByTestId("tool-window-tab-drag-ghost").textContent).toContain(
      "Return to current window",
    );

    fireEvent.pointerUp(window, { clientX: 20, clientY: 180 });

    expect(onMoveToolWindow).not.toHaveBeenCalled();
    expect(onCreateFloatingToolWindow).not.toHaveBeenCalled();
    expect(onMoveToolWindowToFloatingModal).not.toHaveBeenCalled();
  });

  it("moves a floating modal tab to a dock side", () => {
    mockDragGeometry();
    const onMoveToolWindow = vi.fn();
    render(layoutNode(firstTab, { onMoveToolWindow }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Query History" }), {
      button: 0,
      clientX: 540,
      clientY: 160,
    });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 180 });
    fireEvent.pointerUp(window, { clientX: 20, clientY: 180 });

    expect(onMoveToolWindow).toHaveBeenCalledWith("queryHistory", "left");
  });

  it("prioritizes side dock zones over floating modal grouping", () => {
    mockDragGeometry({ floatingRect: makeRect(960, 100, 80, 320) });
    const onMoveToolWindow = vi.fn();
    const onMoveToolWindowToFloatingModal = vi.fn();
    render(
      layoutNode(firstTab, {
        onMoveToolWindow,
        onMoveToolWindowToFloatingModal,
      }),
    );

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 980, clientY: 180 });

    expect(screen.queryByTestId("tool-window-tab-drag-target-zone")).toBeNull();
    expect(screen.getByTestId("tool-window-tab-drag-ghost").textContent).toContain(
      "Move to right pane",
    );

    fireEvent.pointerUp(window, { clientX: 980, clientY: 180 });

    expect(onMoveToolWindow).toHaveBeenCalledWith("projectFiles", "right");
    expect(onMoveToolWindowToFloatingModal).not.toHaveBeenCalled();
  });

  it("creates a new floating modal when dropped in free workspace", () => {
    mockDragGeometry();
    const onCreateFloatingToolWindow = vi.fn();
    render(layoutNode(firstTab, { onCreateFloatingToolWindow }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 420, clientY: 420 });
    fireEvent.pointerUp(window, { clientX: 420, clientY: 420 });

    expect(onCreateFloatingToolWindow).toHaveBeenCalledWith("projectFiles", {
      x: 386,
      y: 380,
      width: 360,
      height: 420,
    });
  });

  it("does not move or float the tab when dropped back on the source group", () => {
    mockDragGeometry();
    const onCreateFloatingToolWindow = vi.fn();
    const onMoveToolWindowToFloatingModal = vi.fn();
    render(
      layoutNode(firstTab, {
        onCreateFloatingToolWindow,
        onMoveToolWindowToFloatingModal,
      }),
    );

    fireEvent.pointerDown(screen.getByRole("button", { name: "Project files" }), {
      button: 0,
      clientX: 30,
      clientY: 80,
    });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 160 });
    fireEvent.pointerUp(window, { clientX: 120, clientY: 160 });

    expect(onCreateFloatingToolWindow).not.toHaveBeenCalled();
    expect(onMoveToolWindowToFloatingModal).not.toHaveBeenCalled();
  });
});

function mockDragGeometry(
  options: {
    floatingRect?: DOMRect;
  } = {},
) {
  const rootRect = makeRect(10, 20, 1000, 800);
  const sourceRect = makeRect(10, 60, 260, 720);
  const floatingRect = options.floatingRect ?? makeRect(500, 100, 360, 320);
  const sourceTabStripRect = makeRect(10, 60, 260, 48);
  const floatingTabStripRect = makeRect(500, 140, 360, 48);
  const projectFilesTabRect = makeRect(24, 72, 90, 28);
  const databaseSchemasTabRect = makeRect(124, 72, 112, 28);
  const queryHistoryTabRect = makeRect(520, 148, 110, 28);
  const snippetsTabRect = makeRect(640, 148, 86, 28);

  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function getBoundingClientRect(this: HTMLElement) {
      if (this.classList.contains("db-surface-app")) {
        return rootRect;
      }

      if (this.dataset.testid === "mock-source-dock") {
        return sourceRect;
      }

      if (this.dataset.testid === "mock-source-tab-strip") {
        return sourceTabStripRect;
      }

      if (this.dataset.testid === "mock-floating-modal") {
        return floatingRect;
      }

      if (this.dataset.testid === "mock-floating-tab-strip") {
        return floatingTabStripRect;
      }

      if (this.dataset.testid === "mock-project-files-tab") {
        return projectFilesTabRect;
      }

      if (this.dataset.testid === "mock-database-schemas-tab") {
        return databaseSchemasTabRect;
      }

      if (this.dataset.testid === "mock-query-history-tab") {
        return queryHistoryTabRect;
      }

      if (this.dataset.testid === "mock-snippets-tab") {
        return snippetsTabRect;
      }

      return makeRect(0, 0, 100, 40);
    },
  );

  Object.defineProperty(document, "elementsFromPoint", {
    configurable: true,
    value: vi.fn((clientX: number, clientY: number) => {
      const floatingModal = screen.queryByTestId("mock-floating-modal");
      const projectFilesTab = screen.queryByTestId("mock-project-files-tab");
      const databaseSchemasTab = screen.queryByTestId("mock-database-schemas-tab");
      const queryHistoryTab = screen.queryByTestId("mock-query-history-tab");
      const snippetsTab = screen.queryByTestId("mock-snippets-tab");

      if (projectFilesTab && pointInRect(clientX, clientY, projectFilesTabRect)) {
        return [projectFilesTab];
      }

      if (
        databaseSchemasTab &&
        pointInRect(clientX, clientY, databaseSchemasTabRect)
      ) {
        return [databaseSchemasTab];
      }

      if (queryHistoryTab && pointInRect(clientX, clientY, queryHistoryTabRect)) {
        return [queryHistoryTab, floatingModal].filter(Boolean);
      }

      if (snippetsTab && pointInRect(clientX, clientY, snippetsTabRect)) {
        return [snippetsTab, floatingModal].filter(Boolean);
      }

      if (
        floatingModal &&
        pointInRect(clientX, clientY, floatingRect)
      ) {
        return [floatingModal];
      }

      return [];
    }),
  });
}

function pointInRect(clientX: number, clientY: number, rect: DOMRect) {
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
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
