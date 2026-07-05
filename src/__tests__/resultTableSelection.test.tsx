// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResultsPanel } from "../components/ResultsPanel";
import type { ResultsCommandBridge } from "../lib/commands/types";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type {
  AppSettings,
  DatabaseKind,
  JsonValue,
  QueryExecutionResult,
  QueryResultOutputFormat,
} from "../types";

const tableHookState = vi.hoisted(() => ({
  columnRefs: [] as unknown[],
}));

vi.mock("@monaco-editor/react", () => ({
  default: () => null,
}));

vi.mock("@tanstack/react-table", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-table")>();

  return {
    ...actual,
    useReactTable: (
      options: Parameters<typeof actual.useReactTable>[0],
    ) => {
      tableHookState.columnRefs.push(options.columns);
      return actual.useReactTable(options);
    },
  };
});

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

function makeResult(rows: Record<string, JsonValue>[]): QueryExecutionResult {
  return {
    resultSets: [
      {
        id: "result-1",
        label: "Query 1",
        result: {
          kind: "table",
          columns: [
            { key: "id", name: "Id", dataType: "integer" },
            { key: "value", name: "Value", dataType: "text" },
            { key: "payload", name: "Payload", dataType: "json" },
          ],
          rows,
          rowCount: rows.length,
        },
      },
    ],
    logs: [],
    executionTimeMs: 12,
  };
}

function makeLoggedResult(rows: Record<string, JsonValue>[]): QueryExecutionResult {
  return {
    ...makeResult(rows),
    logs: [
      {
        id: "log-1",
        tone: "info",
        title: "Execution log",
        message: "SELECT 1;",
      },
    ],
  };
}

function renderResults(
  result: QueryExecutionResult,
  options?: {
    resultRenderKey?: string;
    settings?: AppSettings;
    onRememberDefaultOutputFormat?: (
      databaseKind: DatabaseKind,
      format: QueryResultOutputFormat,
    ) => void;
    onResultsBridgeChange?: (bridge: ResultsCommandBridge | null) => void;
  },
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const settings = options?.settings ?? DEFAULT_APP_SETTINGS;

  function render(nextResult: QueryExecutionResult) {
    renderWithKey(nextResult, options?.resultRenderKey);
  }

  function renderWithKey(nextResult: QueryExecutionResult, resultRenderKey?: string) {
    act(() => {
      root.render(
        <ResultsPanel
          result={nextResult}
          resultRenderKey={resultRenderKey}
          databaseKind="postgresql"
          error={undefined}
          running={false}
          showColumnTypes
          showRowNumbers={settings.results.showRowNumbers}
          settings={settings}
          onRememberDefaultOutputFormat={options?.onRememberDefaultOutputFormat}
          onResultsBridgeChange={options?.onResultsBridgeChange}
        />,
      );
    });
  }

  render(result);

  return {
    container,
    rerender: render,
    rerenderWithKey: renderWithKey,
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function getColumnValues(container: HTMLElement, columnKey: string) {
  return Array.from(
    container.querySelectorAll<HTMLTableCellElement>(`tbody td[data-column-key="${columnKey}"]`),
  ).map((cell) => cell.textContent?.trim() ?? "");
}

let mountedRoot: ReturnType<typeof renderResults> | null = null;
let writeText: ReturnType<typeof vi.fn>;

function getMountedRoot() {
  if (!mountedRoot) {
    throw new Error("Expected mounted root to exist");
  }

  return mountedRoot;
}

beforeEach(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  writeText = vi.fn().mockResolvedValue(undefined);
  tableHookState.columnRefs = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText,
    },
  });
});

afterEach(() => {
  mountedRoot?.unmount();
  mountedRoot = null;
  vi.clearAllMocks();
});

describe("table cell selection and copy", () => {
  it("sorts rows locally when a header is clicked", () => {
    mountedRoot = renderResults(
      makeResult([
        { id: 10, value: "Bravo", payload: { status: "b" } },
        { id: 2, value: "Alpha", payload: { status: "a" } },
        { id: 30, value: "Charlie", payload: { status: "c" } },
      ]),
    );
    const root = getMountedRoot();

    const idHeader = root.container.querySelector<HTMLButtonElement>(
      'button[data-sort-column="id"]',
    );

    expect(idHeader).not.toBeNull();
    expect(getColumnValues(root.container, "id")).toEqual(["10", "2", "30"]);

    act(() => {
      idHeader?.click();
    });

    expect(getColumnValues(root.container, "id")).toEqual(["2", "10", "30"]);

    act(() => {
      root.container
        .querySelector<HTMLButtonElement>('button[data-sort-column="id"]')
        ?.click();
    });

    expect(getColumnValues(root.container, "id")).toEqual(["30", "10", "2"]);

    act(() => {
      root.container
        .querySelector<HTMLButtonElement>('button[data-sort-column="id"]')
        ?.click();
    });

    expect(getColumnValues(root.container, "id")).toEqual(["10", "2", "30"]);
  });

  it("hides the row-number gutter when the setting is disabled", () => {
    mountedRoot = renderResults(
      makeResult([{ id: 1, value: "Alpha", payload: { status: "ok" } }]),
      {
        settings: {
          ...DEFAULT_APP_SETTINGS,
          results: {
            ...DEFAULT_APP_SETTINGS.results,
            showRowNumbers: false,
          },
        },
      },
    );
    const root = getMountedRoot();

    expect(
      Array.from(root.container.querySelectorAll("th")).some(
        (cell) => cell.textContent?.trim() === "#",
      ),
    ).toBe(false);
  });

  it("reports export-capable bridge state for the active result view", () => {
    const onResultsBridgeChange = vi.fn();
    mountedRoot = renderResults(
      makeLoggedResult([{ id: 1, value: "Alpha", payload: { status: "ok" } }]),
      {
        onResultsBridgeChange,
      },
    );
    const root = getMountedRoot();

    const initialBridge =
      onResultsBridgeChange.mock.calls[onResultsBridgeChange.mock.calls.length - 1]?.[0] as
      | ResultsCommandBridge
      | null;

    expect(initialBridge?.getActiveResultLabel()).toBe("Query 1");
    expect(initialBridge?.canExport("csv")).toBe(true);
    expect(initialBridge?.canExport("json")).toBe(true);

    const logsButton = Array.from(
      root.container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((button) => button.textContent?.trim() === "Logs");

    expect(logsButton).not.toBeUndefined();

    act(() => {
      logsButton?.click();
    });

    expect(
      onResultsBridgeChange.mock.calls[onResultsBridgeChange.mock.calls.length - 1]?.[0],
    ).toBeNull();
  });

  it("filters rows locally from a header filter input", () => {
    mountedRoot = renderResults(
      makeResult([
        { id: 1, value: "Shipping", payload: { status: "ok" } },
        { id: 2, value: "Invoice", payload: { status: "hold" } },
        { id: 3, value: "Shipyard", payload: { status: "new" } },
      ]),
    );
    const root = getMountedRoot();

    const filterButton = root.container.querySelector<HTMLButtonElement>(
      'button[data-filter-button="value"]',
    );

    expect(filterButton).not.toBeNull();

    act(() => {
      filterButton?.click();
    });

    const filterInput = root.container.querySelector<HTMLInputElement>(
      'input[data-filter-input="value"]',
    );

    expect(filterInput).not.toBeNull();

    act(() => {
      if (filterInput) {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set;
        setter?.call(filterInput, "ship");
        filterInput.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });

    expect(getColumnValues(root.container, "value")).toEqual([
      "Shipping",
      "Shipyard",
    ]);
  });

  it("moves the selected state between clicked cells", () => {
    mountedRoot = renderResults(
      makeResult([
        { id: 1, value: "Alpha", payload: { status: "ok" } },
        { id: 2, value: "Beta", payload: { status: "warn" } },
      ]),
    );
    const root = getMountedRoot();

    const firstCell = root.container.querySelector<HTMLTableCellElement>(
      'td[data-row-index="0"][data-column-key="value"]',
    );
    const secondCell = root.container.querySelector<HTMLTableCellElement>(
      'td[data-row-index="1"][data-column-key="value"]',
    );

    expect(firstCell).not.toBeNull();
    expect(secondCell).not.toBeNull();
    const initialColumns =
      tableHookState.columnRefs[tableHookState.columnRefs.length - 1];

    act(() => {
      firstCell?.click();
    });

    expect(
      tableHookState.columnRefs[tableHookState.columnRefs.length - 1],
    ).toBe(initialColumns);
    expect(
      root.container.querySelector<HTMLElement>(
        'td[data-row-index="0"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("true");
    expect(
      root.container.querySelector<HTMLElement>(
        'td[data-row-index="1"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("false");

    act(() => {
      root.container
        .querySelector<HTMLElement>('td[data-row-index="1"][data-column-key="value"]')
        ?.click();
    });

    expect(
      root.container.querySelector<HTMLElement>(
        'td[data-row-index="0"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("false");
    expect(
      root.container.querySelector<HTMLElement>(
        'td[data-row-index="1"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("true");
  });

  it("applies selection styling to the table cell instead of the inner value block", () => {
    mountedRoot = renderResults(
      makeResult([{ id: 1, value: "Alpha", payload: { status: "ok" } }]),
    );
    const root = getMountedRoot();

    const cell = root.container.querySelector<HTMLTableCellElement>(
      'td[data-row-index="0"][data-column-key="value"]',
    );

    expect(cell).not.toBeNull();

    act(() => {
      cell?.click();
    });

    const selectedCell = root.container.querySelector<HTMLTableCellElement>(
      'td[data-row-index="0"][data-column-key="value"]',
    );
    const valueBlock = selectedCell?.firstElementChild;

    expect(selectedCell?.classList.contains("db-selection")).toBe(true);
    expect(valueBlock?.classList.contains("db-selection")).toBe(false);
  });

  it("copies the selected primitive cell with Ctrl+C", async () => {
    mountedRoot = renderResults(
      makeResult([{ id: 1, value: "Shipping", payload: { status: "ok" } }]),
    );
    const root = getMountedRoot();

    const cell = root.container.querySelector<HTMLTableCellElement>(
      'td[data-row-index="0"][data-column-key="value"]',
    );
    const table = root.container.querySelector<HTMLElement>('[aria-label="Result table"]');

    act(() => {
      cell?.click();
    });

    expect(document.activeElement).toBe(table);

    await act(async () => {
      table?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "c",
          ctrlKey: true,
          bubbles: true,
        }),
      );
    });

    expect(writeText).toHaveBeenCalledWith("Shipping");
  });

  it("copies object cells as formatted JSON", async () => {
    mountedRoot = renderResults(
      makeResult([{ id: 1, value: "Row", payload: { status: "ok", count: 2 } }]),
    );
    const root = getMountedRoot();

    const cell = root.container.querySelector<HTMLTableCellElement>(
      'td[data-row-index="0"][data-column-key="payload"]',
    );
    const table = root.container.querySelector<HTMLElement>('[aria-label="Result table"]');

    act(() => {
      cell?.click();
    });

    await act(async () => {
      table?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "c",
          metaKey: true,
          bubbles: true,
        }),
      );
    });

    expect(writeText).toHaveBeenCalledWith('{\n  "status": "ok",\n  "count": 2\n}');
  });

  it("clears selection when a new result set is rendered", () => {
    mountedRoot = renderResults(
      makeResult([{ id: 1, value: "Alpha", payload: { status: "ok" } }]),
    );
    const root = getMountedRoot();

    const cell = root.container.querySelector<HTMLTableCellElement>(
      'td[data-row-index="0"][data-column-key="value"]',
    );

    act(() => {
      cell?.click();
    });

    expect(
      root.container.querySelector<HTMLElement>(
        'td[data-row-index="0"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("true");

    root.rerender(
      makeResult([{ id: 9, value: "Gamma", payload: { status: "new" } }]),
    );

    const nextCell = root.container.querySelector<HTMLTableCellElement>(
      'td[data-row-index="0"][data-column-key="value"]',
    );

    expect(nextCell?.dataset.selected).toBe("false");
  });

  it("renders the new execution body when result-set ids repeat", () => {
    mountedRoot = renderResults(
      makeResult([{ id: 1, value: "Alpha", payload: { status: "old" } }]),
      { resultRenderKey: "tab-a:1" },
    );
    const root = getMountedRoot();

    expect(root.container.textContent).toContain("Alpha");

    root.rerenderWithKey(
      makeResult([{ id: 2, value: "Beta", payload: { status: "new" } }]),
      "tab-b:1",
    );

    expect(root.container.textContent).toContain("Beta");
    expect(root.container.textContent).not.toContain("Alpha");
  });

  it("opens logs first when the setting prefers logs", () => {
    mountedRoot = renderResults(
      makeLoggedResult([{ id: 1, value: "Alpha", payload: { status: "ok" } }]),
      {
        settings: {
          ...DEFAULT_APP_SETTINGS,
          results: {
            ...DEFAULT_APP_SETTINGS.results,
            initialActivePane: "logs",
          },
        },
      },
    );
    const root = getMountedRoot();

    expect(root.container.textContent).toContain("Execution log");
    expect(root.container.textContent).toContain("SELECT 1;");
  });

  it("remembers manual format changes when enabled", () => {
    const onRememberDefaultOutputFormat = vi.fn();
    mountedRoot = renderResults(
      makeResult([{ id: 1, value: "Alpha", payload: { status: "ok" } }]),
      {
        settings: {
          ...DEFAULT_APP_SETTINGS,
          results: {
            ...DEFAULT_APP_SETTINGS.results,
            rememberLastOutputFormat: true,
          },
        },
        onRememberDefaultOutputFormat,
      },
    );
    const root = getMountedRoot();
    const jsonToggle = Array.from(root.container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "json",
    );

    expect(jsonToggle).not.toBeUndefined();

    act(() => {
      jsonToggle?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(onRememberDefaultOutputFormat).toHaveBeenCalledWith("postgresql", "json");
  });
});
