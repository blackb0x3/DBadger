import { useState } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { QueryTabs } from "../components/QueryTabs";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type { ConnectionConfig, QueryTab } from "../types";

const editorRender = vi.hoisted(() => vi.fn());

vi.mock("@monaco-editor/react", () => ({
  default: () => {
    editorRender();
    return <div data-testid="editor" />;
  },
}));

const tabs: QueryTab[] = [
  {
    id: "tab-1",
    title: "Query 1",
    connectionId: "conn-1",
    query: "select 1;",
    source: { kind: "scratchpad" },
  },
  {
    id: "tab-2",
    title: "Report.sql",
    connectionId: "conn-2",
    query: "select top 1 * from dbo.Users;",
    source: { kind: "file", path: "C:\\queries\\Report.sql" },
    savedQuery: "select top 1 * from dbo.Users;",
  },
];
const connections: ConnectionConfig[] = [
  {
    id: "conn-1",
    name: "Local",
    kind: "postgresql",
    host: "localhost",
    port: 5432,
    database: "app",
    username: "postgres",
    password: "",
    ssl: false,
  },
  {
    id: "conn-2",
    name: "Warehouse",
    kind: "azuresql",
    server: "warehouse.database.windows.net",
    port: 1433,
    database: "warehouse",
    encrypt: true,
    trustServerCertificate: false,
    schemaVisibility: "dboOnly",
    auth: {
      mode: "sql",
      username: "sqladmin",
      password: "",
    },
  },
];
const onSelectTab = vi.fn();
const onAddTab = vi.fn();
const onCloseTab = vi.fn(async () => true);
const onUpdateTab = vi.fn();
const onRun = vi.fn();
const onCancel = vi.fn();
const onLoadSchema = vi.fn(async () => []);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function Harness() {
  const [resultCount, setResultCount] = useState(0);

  return (
    <>
      <button type="button" onClick={() => setResultCount((value) => value + 1)}>
        Deliver result
      </button>
      <output>{resultCount}</output>
      <QueryTabs
        tabs={tabs}
        activeTabId="tab-1"
        connections={connections}
        onSelectTab={onSelectTab}
        onAddTab={onAddTab}
        onCloseTab={onCloseTab}
        onUpdateTab={onUpdateTab}
        onRun={onRun}
        onCancel={onCancel}
        running={false}
        editorSettings={DEFAULT_APP_SETTINGS.editor}
        editorColorScheme={DEFAULT_APP_SETTINGS.appearance.editorColorScheme}
        onLoadSchema={onLoadSchema}
      />
    </>
  );
}

describe("QueryTabs memoization", () => {
  it("renders accessible compact icons for database and source badges", () => {
    const view = render(<Harness />);

    expect(view.getByRole("img", { name: "PostgreSQL" })).toBeTruthy();
    expect(view.getByRole("img", { name: "Azure SQL" })).toBeTruthy();
    expect(view.getByRole("img", { name: "Scratchpad tab" })).toBeTruthy();
    expect(view.getByRole("img", { name: "File tab" })).toBeTruthy();
  });

  it("keeps the close tab accessible name and closes the tab", () => {
    const view = render(<Harness />);

    fireEvent.click(view.getByRole("button", { name: "Close Query 1" }));

    expect(onCloseTab).toHaveBeenCalledWith("tab-1");
  });

  it("runs the active tab query from the toolbar button", () => {
    const view = render(<Harness />);

    fireEvent.click(view.getByRole("button", { name: "Run query" }));

    expect(onRun).toHaveBeenCalledWith("tab-1", "select 1;");
  });

  it("requests the new query tab chooser from the plus button", () => {
    const view = render(<Harness />);

    fireEvent.click(view.getByRole("button", { name: "New tab" }));

    expect(onAddTab).toHaveBeenCalledOnce();
  });

  it("does not rerender when an unrelated result is delivered", () => {
    const view = render(<Harness />);

    expect(editorRender).toHaveBeenCalledTimes(1);

    fireEvent.click(view.getByRole("button", { name: "Deliver result" }));

    expect(view.getByText("1")).toBeTruthy();
    expect(editorRender).toHaveBeenCalledTimes(1);
  });
});
