// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResultsPanel } from "../components/ResultsPanel";
import { useQueryTabs } from "../hooks/useQueryTabs";
import { invokeExecuteQuery } from "../lib/ipc";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type {
  AppToast,
  AppSettings,
  ConnectionConfig,
  QueryExecutionResult,
} from "../types";

vi.mock("@tauri-apps/api/path", () => ({
  join: (...parts: string[]) => Promise.resolve(parts.join("/")),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppConfig: 1 },
  exists: vi.fn().mockResolvedValue(false),
  mkdir: vi.fn().mockResolvedValue(undefined),
  readTextFile: vi.fn().mockResolvedValue("{}"),
  writeTextFile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  message: vi.fn(),
}));

vi.mock("../lib/ipc", () => ({
  invokeExecuteQuery: vi.fn(),
  invokeCancelQuery: vi.fn(),
  invokeGetSecretVariable: vi.fn(),
}));

vi.mock("../lib/projectFiles", () => ({
  pickQueryFile: vi.fn(),
  promptSaveQueryFile: vi.fn(),
  readQueryFile: vi.fn(),
  writeQueryFile: vi.fn(),
}));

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

const postgresConnection: ConnectionConfig = {
  id: "conn-1",
  name: "Test DB",
  kind: "postgresql",
  host: "localhost",
  port: 5432,
  database: "test",
  username: "user",
  password: "pass",
  ssl: false,
};

const settings: AppSettings = {
  ...DEFAULT_APP_SETTINGS,
  workspace: {
    ...DEFAULT_APP_SETTINGS.workspace,
    defaultNewTabConnectionMode: "active",
  },
};

function makeTableResult(values: [number, number, number]): QueryExecutionResult {
  return {
    resultSets: [
      {
        id: "result-1",
        label: "Result 1",
        result: {
          kind: "table",
          columns: [
            { key: "column_1", name: "column_1", dataType: "int4" },
            { key: "column_2", name: "column_2", dataType: "int4" },
            { key: "column_3", name: "column_3", dataType: "int4" },
          ],
          rows: [
            {
              column_1: values[0],
              column_2: values[1],
              column_3: values[2],
            },
          ],
          rowCount: 1,
        },
      },
    ],
    logs: [],
    executionTimeMs: 1,
  };
}

type QueryTabsState = ReturnType<typeof useQueryTabs>;

function getColumnValues(container: HTMLElement, columnKey: string) {
  return Array.from(
    container.querySelectorAll<HTMLTableCellElement>(`tbody td[data-column-key="${columnKey}"]`),
  ).map((cell) => cell.textContent?.trim() ?? "");
}

function QueryWorkspaceHarness({
  onState,
}: {
  onState: (state: QueryTabsState) => void;
}) {
  const state = useQueryTabs(
    [postgresConnection],
    "conn-1",
    undefined,
    settings,
    (_toast: Omit<AppToast, "id">) => undefined,
    false,
  );
  const activeWorkspaceTab = state.activeWorkspaceTab;
  onState(state);

  return (
    <ResultsPanel
      result={activeWorkspaceTab?.execution.result}
      resultRenderKey={activeWorkspaceTab?.execution.resultKey}
      databaseKind={activeWorkspaceTab?.execution.databaseKind}
      error={activeWorkspaceTab?.execution.error}
      running={state.isActiveTabRunning}
      showColumnTypes={settings.results.showColumnTypes}
      showRowNumbers={settings.results.showRowNumbers}
      settings={settings}
      resultsUiState={activeWorkspaceTab?.resultsUi}
      onResultsUiStateChange={
        activeWorkspaceTab
          ? (value) => state.updateTabResultsUi(activeWorkspaceTab.tab.id, value)
          : undefined
      }
    />
  );
}

describe("query workspace results integration", () => {
  beforeEach(() => {
    Object.assign(globalThis, {
      IS_REACT_ACT_ENVIRONMENT: true,
    });
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders results owned by the active query tab when switching tabs", async () => {
    vi.mocked(invokeExecuteQuery)
      .mockResolvedValueOnce(makeTableResult([1, 2, 3]))
      .mockResolvedValueOnce(makeTableResult([4, 5, 6]));

    let state!: QueryTabsState;
    const rendered = render(
      <QueryWorkspaceHarness
        onState={(nextState) => {
          state = nextState;
        }}
      />,
    );

    act(() =>
      state.restoreScratchpadSession({
        tabs: [
          {
            id: "tab-a",
            title: "Pwinty - Test 1",
            query: "select 4, 5, 6",
            connectionId: "conn-1",
          },
          {
            id: "tab-b",
            title: "Pwinty - Test 2",
            query: "select 1, 2, 3",
            connectionId: "conn-1",
          },
        ],
        activeTabId: "tab-b",
      }),
    );

    await act(async () => {
      await state.runQuery("tab-b", "select 1, 2, 3");
    });

    expect(getColumnValues(rendered.container, "column_1")).toEqual(["1"]);
    expect(getColumnValues(rendered.container, "column_2")).toEqual(["2"]);
    expect(getColumnValues(rendered.container, "column_3")).toEqual(["3"]);

    act(() => state.setActiveTabId("tab-a"));
    expect(rendered.container.textContent).toContain("Query results will appear here");

    await act(async () => {
      await state.runQuery("tab-a", "select 4, 5, 6");
    });

    expect(getColumnValues(rendered.container, "column_1")).toEqual(["4"]);
    expect(getColumnValues(rendered.container, "column_2")).toEqual(["5"]);
    expect(getColumnValues(rendered.container, "column_3")).toEqual(["6"]);

    act(() => state.setActiveTabId("tab-b"));

    expect(getColumnValues(rendered.container, "column_1")).toEqual(["1"]);
    expect(getColumnValues(rendered.container, "column_2")).toEqual(["2"]);
    expect(getColumnValues(rendered.container, "column_3")).toEqual(["3"]);
  });
});
