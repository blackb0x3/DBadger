// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QueryTabs } from "../components/QueryTabs";
import { ResultsPanel } from "../components/ResultsPanel";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type {
  AppSettings,
  ConnectionConfig,
  QueryExecutionResult,
  QueryTab,
} from "../types";

const { editorMock } = vi.hoisted(() => ({
  editorMock: vi.fn((props: Record<string, unknown>) => (
    <div
      data-testid="monaco-editor"
      data-theme={String(props.theme ?? "")}
      data-language={String(props.language ?? props.defaultLanguage ?? "")}
    />
  )),
}));

vi.mock("@monaco-editor/react", () => ({
  default: editorMock,
}));

function renderIntoDom(node: ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(node);
  });

  return {
    container,
    rerender(nextNode: ReactNode) {
      act(() => {
        root.render(nextNode);
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

let mountedRoot: ReturnType<typeof renderIntoDom> | null = null;

beforeEach(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  editorMock.mockClear();
});

afterEach(() => {
  mountedRoot?.unmount();
  mountedRoot = null;
  vi.clearAllMocks();
});

describe("appearance themes", () => {
  it("passes the selected editor theme to the query editor", () => {
    const tabs: QueryTab[] = [
      {
        id: "tab-1",
        title: "Query 1",
        connectionId: "connection-1",
        query: "select 1;",
        source: { kind: "scratchpad" },
      },
    ];
    const connections: ConnectionConfig[] = [
      {
        id: "connection-1",
        name: "Local Postgres",
        kind: "postgresql",
        host: "localhost",
        port: 5432,
        database: "app",
        username: "postgres",
        password: "",
        ssl: false,
      },
    ];

    mountedRoot = renderIntoDom(
      <QueryTabs
        tabs={tabs}
        activeTabId="tab-1"
        connections={connections}
        onSelectTab={() => undefined}
        onAddTab={() => undefined}
        onCloseTab={async () => true}
        onUpdateTab={() => undefined}
        onRun={() => undefined}
        onCancel={() => undefined}
        running={false}
        editorSettings={DEFAULT_APP_SETTINGS.editor}
        editorColorScheme="visual-studio-dark"
        onLoadSchema={async () => []}
      />,
    );

    const editorCall = editorMock.mock.calls[editorMock.mock.calls.length - 1]?.[0] as
      | Record<string, unknown>
      | undefined;
    expect(editorCall?.theme).toBe("visual-studio-dark");
    expect(editorCall?.language).toBe("sql");
  });

  it("passes the selected editor theme to the raw results editor", () => {
    const settings: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      appearance: {
        appColorScheme: "dbadger-dark",
        editorColorScheme: "jetbrains-light",
      },
    };
    const result: QueryExecutionResult = {
      resultSets: [
        {
          id: "result-1",
          label: "Docs",
          result: {
            kind: "documents",
            documents: [{ id: 1, status: "ok" }],
            rowCount: 1,
          },
        },
      ],
      logs: [],
      executionTimeMs: 12,
    };

    mountedRoot = renderIntoDom(
      <ResultsPanel
        result={result}
        databaseKind="mongodb"
        error={undefined}
        running={false}
        showColumnTypes
        showRowNumbers={settings.results.showRowNumbers}
        settings={settings}
      />,
    );

    const rawButton = Array.from(
      mountedRoot.container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((button) => button.textContent?.trim() === "Raw");

    expect(rawButton).not.toBeUndefined();

    act(() => {
      rawButton?.click();
    });

    const editorCall = editorMock.mock.calls[editorMock.mock.calls.length - 1]?.[0] as
      | Record<string, unknown>
      | undefined;
    expect(editorCall?.theme).toBe("jetbrains-light");
    expect(editorCall?.defaultLanguage).toBe("json");
  });
});
