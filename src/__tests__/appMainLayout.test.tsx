// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppMainLayout } from "../components/AppMainLayout";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type {
  AppSettings,
  ConnectionConfig,
  QueryTab,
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
  ToolWindowHost: () => null,
}));

afterEach(() => {
  cleanup();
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

function layoutNode(activeQueryTab: QueryTab) {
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
      onOpenSettings={vi.fn()}
      onCloseApp={vi.fn()}
      onCloseToolWindow={vi.fn()}
      onSelectToolWindow={vi.fn()}
      onSelectFloatingToolWindow={vi.fn()}
      onToolWindowWidthCommit={vi.fn()}
      onCreateFloatingToolWindow={vi.fn()}
      onMoveToolWindowToFloatingModal={vi.fn()}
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
});
