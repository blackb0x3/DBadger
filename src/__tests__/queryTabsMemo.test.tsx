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
  it("runs the active tab query from the toolbar button", () => {
    onRun.mockClear();
    const view = render(<Harness />);

    fireEvent.click(view.getByRole("button", { name: "Run query" }));

    expect(onRun).toHaveBeenCalledWith("tab-1", "select 1;");
  });

  it("does not rerender when an unrelated result is delivered", () => {
    editorRender.mockClear();
    const view = render(<Harness />);

    expect(editorRender).toHaveBeenCalledTimes(1);

    fireEvent.click(view.getByRole("button", { name: "Deliver result" }));

    expect(view.getByText("1")).toBeTruthy();
    expect(editorRender).toHaveBeenCalledTimes(1);
  });
});
