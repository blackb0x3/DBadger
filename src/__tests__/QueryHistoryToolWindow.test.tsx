// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { QueryHistorySnapshotDialog } from "../components/QueryHistorySnapshotDialog";
import { QueryHistoryToolWindow } from "../components/QueryHistoryToolWindow";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type { QueryHistoryEntry } from "../types";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * 40,
        end: (index + 1) * 40,
      })),
    getTotalSize: () => count * 40,
  }),
}));

vi.mock("@monaco-editor/react", () => ({
  default: () => <div data-testid="monaco-editor" />,
}));

afterEach(() => {
  cleanup();
});

const entry: QueryHistoryEntry = {
  id: "history-1",
  connectionId: "connection-1",
  connectionName: "Warehouse",
  connectionKind: "postgresql",
  query: "SELECT id, name FROM users",
  executedAt: "2026-06-30T12:00:00.000Z",
  durationMs: 18,
  resultSetCount: 1,
  rowCounts: [2],
  status: "success",
  result: {
    executionTimeMs: 18,
    logs: [],
    resultSets: [
      {
        id: "result-1",
        label: "Result 1",
        result: {
          kind: "table",
          columns: [
            { key: "id", name: "id", dataType: "integer" },
            { key: "name", name: "name", dataType: "text" },
          ],
          rows: [
            { id: 1, name: "Ada" },
            { id: 2, name: "Grace" },
          ],
          rowCount: 2,
        },
      },
    ],
  },
};

describe("QueryHistoryToolWindow", () => {
  it("opens history cards and exposes new-tab creation without rerun or source actions", () => {
    const onOpenEntry = vi.fn();
    const onCreateQueryTab = vi.fn();

    render(
      <QueryHistoryToolWindow
        entries={[entry]}
        enabled
        onClear={vi.fn()}
        onOpenEntry={onOpenEntry}
        onCreateQueryTab={onCreateQueryTab}
      />,
    );

    expect(screen.queryByTitle("Rerun query")).toBeNull();
    expect(screen.queryByTitle("Open source")).toBeNull();
    expect(screen.queryByText("Scratch 1")).toBeNull();

    fireEvent.click(screen.getByText("Warehouse"));
    expect(onOpenEntry).toHaveBeenCalledWith(entry);

    fireEvent.click(screen.getByTitle("New query tab"));
    expect(onCreateQueryTab).toHaveBeenCalledWith(entry);
    expect(onOpenEntry).toHaveBeenCalledTimes(1);
  });
});

describe("QueryHistorySnapshotDialog", () => {
  it("renders executed query text and historical result rows", () => {
    render(
      <QueryHistorySnapshotDialog
        open
        entry={entry}
        settings={DEFAULT_APP_SETTINGS}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText("SELECT id, name FROM users")).toBeTruthy();
    expect(screen.getByText("Ada")).toBeTruthy();
    expect(screen.getByText("Grace")).toBeTruthy();
    expect(screen.getByRole("dialog").className).toContain("w-full");
  });

  it("renders failure errors without requiring a result snapshot", () => {
    render(
      <QueryHistorySnapshotDialog
        open
        entry={{
          ...entry,
          status: "failure",
          result: undefined,
          resultSetCount: 0,
          rowCounts: [],
          errorMessage: "syntax error",
        }}
        settings={DEFAULT_APP_SETTINGS}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText("SELECT id, name FROM users")).toBeTruthy();
    expect(screen.getByText("syntax error")).toBeTruthy();
  });
});
