// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResultsPanel } from "../components/ResultsPanel";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type { JsonValue, QueryExecutionResult } from "../types";

vi.mock("@monaco-editor/react", () => ({
  default: () => null,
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

function renderResults(result: QueryExecutionResult) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  function render(nextResult: QueryExecutionResult) {
    act(() => {
      root.render(
        <ResultsPanel
          result={nextResult}
          databaseKind="postgresql"
          error={undefined}
          running={false}
          showColumnTypes
          settings={DEFAULT_APP_SETTINGS}
        />,
      );
    });
  }

  render(result);

  return {
    container,
    rerender: render,
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

let mountedRoot: ReturnType<typeof renderResults> | null = null;
let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  writeText = vi.fn().mockResolvedValue(undefined);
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
  it("moves the selected state between clicked cells", () => {
    mountedRoot = renderResults(
      makeResult([
        { id: 1, value: "Alpha", payload: { status: "ok" } },
        { id: 2, value: "Beta", payload: { status: "warn" } },
      ]),
    );

    const firstCell = mountedRoot.container.querySelector<HTMLDivElement>(
      'div[data-row-index="0"][data-column-key="value"]',
    );
    const secondCell = mountedRoot.container.querySelector<HTMLDivElement>(
      'div[data-row-index="1"][data-column-key="value"]',
    );

    expect(firstCell).not.toBeNull();
    expect(secondCell).not.toBeNull();

    act(() => {
      firstCell?.click();
    });

    expect(
      mountedRoot.container.querySelector<HTMLElement>(
        'div[data-row-index="0"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("true");
    expect(
      mountedRoot.container.querySelector<HTMLElement>(
        'div[data-row-index="1"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("false");

    act(() => {
      mountedRoot.container
        .querySelector<HTMLElement>('div[data-row-index="1"][data-column-key="value"]')
        ?.click();
    });

    expect(
      mountedRoot.container.querySelector<HTMLElement>(
        'div[data-row-index="0"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("false");
    expect(
      mountedRoot.container.querySelector<HTMLElement>(
        'div[data-row-index="1"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("true");
  });

  it("copies the selected primitive cell with Ctrl+C", async () => {
    mountedRoot = renderResults(
      makeResult([{ id: 1, value: "Shipping", payload: { status: "ok" } }]),
    );

    const cell = mountedRoot.container.querySelector<HTMLDivElement>(
      'div[data-row-index="0"][data-column-key="value"]',
    );
    const table = mountedRoot.container.querySelector<HTMLElement>('[aria-label="Result table"]');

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

    const cell = mountedRoot.container.querySelector<HTMLDivElement>(
      'div[data-row-index="0"][data-column-key="payload"]',
    );
    const table = mountedRoot.container.querySelector<HTMLElement>('[aria-label="Result table"]');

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

    const cell = mountedRoot.container.querySelector<HTMLDivElement>(
      'div[data-row-index="0"][data-column-key="value"]',
    );

    act(() => {
      cell?.click();
    });

    expect(
      mountedRoot.container.querySelector<HTMLElement>(
        'div[data-row-index="0"][data-column-key="value"]',
      )?.dataset.selected,
    ).toBe("true");

    mountedRoot.rerender(
      makeResult([{ id: 9, value: "Gamma", payload: { status: "new" } }]),
    );

    const nextCell = mountedRoot.container.querySelector<HTMLDivElement>(
      'div[data-row-index="0"][data-column-key="value"]',
    );

    expect(nextCell?.dataset.selected).toBe("false");
  });
});
