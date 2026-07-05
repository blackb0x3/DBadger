// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const editorMock = vi.hoisted(() => ({
  addCommand: vi.fn(),
  focus: vi.fn(),
  revealPositionInCenter: vi.fn(),
  restoreViewState: vi.fn(),
  saveViewState: vi.fn(),
  setPosition: vi.fn(),
}));

vi.mock("@monaco-editor/react", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  function MockEditor(props: {
    onMount?: (
      editor: typeof editorMock,
      monaco: { KeyMod: { CtrlCmd: number }; KeyCode: { Enter: number } },
    ) => void;
  }) {
    React.useEffect(() => {
      props.onMount?.(editorMock, {
        KeyMod: { CtrlCmd: 1 },
        KeyCode: { Enter: 2 },
      });
    }, [props]);

    return React.createElement("div", { "data-testid": "editor" });
  }

  return {
    default: MockEditor,
  };
});

import { QueryTabs } from "../components/QueryTabs";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type { ConnectionConfig, QueryTab } from "../types";

const connections: ConnectionConfig[] = [];
const tabs: QueryTab[] = [
  {
    id: "tab-1",
    title: "report.sql",
    query: "select 1;\nselect 2;",
    source: { kind: "file", path: "/tmp/project/report.sql" },
    savedQuery: "select 1;\nselect 2;",
  },
];

describe("QueryTabs editor navigation", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("applies a pending file navigation target to Monaco", async () => {
    const onApplied = vi.fn();

    render(
      <QueryTabs
        tabs={tabs}
        activeTabId="tab-1"
        connections={connections}
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn(async () => true)}
        onUpdateTab={vi.fn()}
        onRun={vi.fn()}
        onCancel={vi.fn()}
        running={false}
        editorSettings={DEFAULT_APP_SETTINGS.editor}
        editorColorScheme={DEFAULT_APP_SETTINGS.appearance.editorColorScheme}
        pendingEditorNavigationTarget={{
          path: "/tmp/project/report.sql",
          lineNumber: 2,
          column: 8,
        }}
        onPendingEditorNavigationTargetApplied={onApplied}
        onLoadSchema={vi.fn(async () => [])}
      />,
    );

    const position = { lineNumber: 2, column: 8 };

    await waitFor(() => {
      expect(editorMock.setPosition).toHaveBeenCalledWith(position);
    });
    expect(editorMock.revealPositionInCenter).toHaveBeenCalledWith(position);
    expect(editorMock.focus).toHaveBeenCalled();
    expect(onApplied).toHaveBeenCalledOnce();
  });

  it("does not apply a pending target for a different file", async () => {
    render(
      <QueryTabs
        tabs={tabs}
        activeTabId="tab-1"
        connections={connections}
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn(async () => true)}
        onUpdateTab={vi.fn()}
        onRun={vi.fn()}
        onCancel={vi.fn()}
        running={false}
        editorSettings={DEFAULT_APP_SETTINGS.editor}
        editorColorScheme={DEFAULT_APP_SETTINGS.appearance.editorColorScheme}
        pendingEditorNavigationTarget={{
          path: "/tmp/project/other.sql",
          lineNumber: 2,
          column: 8,
        }}
        onPendingEditorNavigationTargetApplied={vi.fn()}
        onLoadSchema={vi.fn(async () => [])}
      />,
    );

    await waitFor(() => {
      expect(editorMock.addCommand).toHaveBeenCalled();
    });
    expect(editorMock.setPosition).not.toHaveBeenCalled();
    expect(editorMock.revealPositionInCenter).not.toHaveBeenCalled();
  });
});
