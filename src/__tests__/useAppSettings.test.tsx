import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppConfig: 1 },
  exists: vi.fn(),
  mkdir: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

import { writeTextFile } from "@tauri-apps/plugin-fs";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import { useAppSettings } from "../hooks/useAppSettings";
import type { AppSettings, QuerySnippet, StoredVariable } from "../types";

const mockWriteTextFile = vi.mocked(writeTextFile);

const SETTINGS_FILE = "dbadger/settings.json";
const SESSION_FILE = "dbadger/session.json";
const LAYOUT_FILE = "dbadger/layout.json";
const QUERY_HISTORY_FILE = "dbadger/query-history.json";
const SNIPPETS_FILE = "dbadger/snippets.json";
const VARIABLES_FILE = "dbadger/variables.json";

describe("useAppSettings domain saves", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("saves preferences without replacing session state", async () => {
    const { result } = renderHook(() => useAppSettings(vi.fn()));
    const current = withRecentFile(DEFAULT_APP_SETTINGS);

    act(() => {
      result.current.applySettings(current);
    });

    await act(async () => {
      await result.current.savePreferences({
        ...current,
        editor: {
          ...current.editor,
          wordWrap: "on",
        },
        recentFiles: [],
      });
    });

    expect(writtenPaths()).toEqual([SETTINGS_FILE]);
    expect(result.current.settings.editor.wordWrap).toBe("on");
    expect(result.current.settings.recentFiles).toEqual(current.recentFiles);
  });

  it("saves session state without replacing preferences", async () => {
    const { result } = renderHook(() => useAppSettings(vi.fn()));
    const current: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      editor: {
        ...DEFAULT_APP_SETTINGS.editor,
        wordWrap: "on",
      },
    };

    act(() => {
      result.current.applySettings(current);
    });

    await act(async () => {
      await result.current.saveSessionTransform((settings) => withRecentFile(settings));
    });

    expect(writtenPaths()).toEqual([SESSION_FILE]);
    expect(result.current.settings.editor.wordWrap).toBe("on");
    expect(result.current.settings.recentFiles).toHaveLength(1);
  });

  it("saves layout state without replacing preferences", async () => {
    const { result } = renderHook(() => useAppSettings(vi.fn()));

    await act(async () => {
      await result.current.saveToolWindowLayout({
        ...DEFAULT_APP_SETTINGS.layout.toolWindows,
        leftDock: {
          ...DEFAULT_APP_SETTINGS.layout.toolWindows.leftDock,
          width: 444,
        },
      });
    });

    expect(writtenPaths()).toEqual([LAYOUT_FILE]);
    expect(result.current.settings.layout.toolWindows.leftDock.width).toBe(444);
    expect(result.current.settings.layout.editorResultsPaneRatio).toBe(
      DEFAULT_APP_SETTINGS.layout.editorResultsPaneRatio,
    );
  });

  it("saves query-history entries without writing preferences", async () => {
    const { result } = renderHook(() => useAppSettings(vi.fn()));

    await act(async () => {
      await result.current.saveQueryHistory((current) => ({
        ...current,
        entries: [
          {
            id: "history-1",
            connectionId: "connection-1",
            connectionName: "Local",
            connectionKind: "postgresql",
            query: "select 1;",
            executedAt: "2026-07-01T00:00:00.000Z",
            durationMs: 5,
            resultSetCount: 0,
            rowCounts: [],
            status: "failure",
            errorMessage: "failed",
          },
        ],
      }));
    });

    expect(writtenPaths()).toEqual([QUERY_HISTORY_FILE]);
    expect(result.current.settings.queryHistory.entries).toHaveLength(1);
  });

  it("saves app snippets and app variables to their own stores", async () => {
    const { result } = renderHook(() => useAppSettings(vi.fn()));
    const snippet = makeSnippet("snippet-1");
    const variable = makeVariable("variable-1");

    await act(async () => {
      await result.current.saveAppSnippets([snippet]);
      await result.current.saveAppVariables([variable]);
    });

    expect(writtenPaths()).toEqual([SNIPPETS_FILE, VARIABLES_FILE]);
    expect(result.current.settings.snippets.app).toEqual([snippet]);
    expect(result.current.settings.variables.app).toEqual([variable]);
  });
});

function writtenPaths() {
  return mockWriteTextFile.mock.calls.map((call) => call[0]);
}

function withRecentFile(settings: AppSettings): AppSettings {
  return {
    ...settings,
    recentFiles: [
      {
        path: "/tmp/project/query.sql",
        name: "query.sql",
        lastOpenedAt: "2026-07-01T00:00:00.000Z",
      },
    ],
  };
}

function makeSnippet(id: string): QuerySnippet {
  return {
    id,
    name: "List users",
    databaseKinds: ["postgresql"],
    query: "SELECT * FROM users;",
    tags: [],
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
  };
}

function makeVariable(id: string): StoredVariable {
  return {
    id,
    name: "tenant_id",
    scope: "app",
    type: "string",
    isSecret: false,
    value: "tenant-1",
    updatedAt: "2026-07-01T00:00:00.000Z",
  };
}
