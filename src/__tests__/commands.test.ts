import { describe, expect, it, vi } from "vitest";

import {
  buildAppMenuModel,
  buildCommandShortcutSections,
  runAppCommand,
} from "../lib/commands/registry";
import type {
  AppCommandContext,
  EditorCommandBridge,
  MenuEntry,
  MenuTabDefinition,
  ResultsCommandBridge,
} from "../lib/commands/types";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type { QueryTab } from "../types";

function makeQueryTab(overrides?: Partial<QueryTab>): QueryTab {
  return {
    id: "tab-1",
    title: "Query 1",
    query: "select 1;",
    source: { kind: "scratchpad" },
    ...overrides,
  };
}

function makeCommandContext(
  overrides?: Partial<AppCommandContext>,
): AppCommandContext {
  return {
    activeTab: undefined,
    activeTabId: undefined,
    tabs: [],
    project: undefined,
    recentFiles: [],
    recentProjects: [],
    settings: DEFAULT_APP_SETTINGS,
    isQueryRunning: false,
    canRunQuery: false,
    editor: null,
    results: null,
    toolWindows: {
      projectFiles: {
        label: "Project Files",
        open: false,
        side: "left",
        floating: false,
      },
      databaseSchemas: {
        label: "Database Schemas",
        open: false,
        side: "left",
        floating: false,
      },
      searchResults: {
        label: "Find + Replace",
        open: false,
        side: "left",
        floating: false,
      },
      queryHistory: {
        label: "Query History",
        open: false,
        side: "right",
        floating: false,
      },
      snippets: {
        label: "Snippets",
        open: false,
        side: "right",
        floating: false,
      },
      diagnosticsLogs: {
        label: "Diagnostics Logs",
        open: false,
        side: "right",
        floating: false,
      },
      storedVariables: {
        label: "Stored Variables",
        open: false,
        side: "right",
        floating: false,
      },
    },
    actions: {
      file: {
        newQueryTab: vi.fn(),
        openFile: vi.fn(),
        openFolder: vi.fn(),
        save: vi.fn().mockResolvedValue(true),
        saveAs: vi.fn().mockResolvedValue(true),
        saveAll: vi.fn().mockResolvedValue(0),
        closeActiveTab: vi.fn().mockResolvedValue(true),
        exportSettings: vi.fn().mockResolvedValue(undefined),
        exportActiveResults: vi.fn().mockResolvedValue(undefined),
      },
      project: {
        close: vi.fn(),
        reload: vi.fn(),
        openRecent: vi.fn().mockResolvedValue(undefined),
        clearRecent: vi.fn().mockResolvedValue(undefined),
      },
      recentFiles: {
        open: vi.fn().mockResolvedValue(undefined),
        clear: vi.fn().mockResolvedValue(undefined),
      },
      dialogs: {
        openConnections: vi.fn(),
        openSettings: vi.fn(),
        openAbout: vi.fn(),
        openKeyboardShortcuts: vi.fn(),
        closeApp: vi.fn(),
      },
      run: {
        runActiveQuery: vi.fn(),
        cancelActiveQuery: vi.fn(),
      },
      toolWindows: {
        toggle: vi.fn(),
        move: vi.fn(),
      },
      appearance: {
        setFontSize: vi.fn(),
        resetFontSize: vi.fn(),
        toggleWordWrap: vi.fn(),
        toggleMinimap: vi.fn(),
        toggleLineNumbers: vi.fn(),
      },
      search: {
        openFindInFiles: vi.fn(),
      },
      help: {
        openDocumentation: vi.fn(),
        openGettingStarted: vi.fn(),
        openWhatsNew: vi.fn(),
      },
    },
    ...overrides,
  };
}

function makeEditorBridge(
  overrides?: Partial<EditorCommandBridge>,
): EditorCommandBridge {
  return {
    hasSelection: vi.fn().mockReturnValue(false),
    undo: vi.fn(),
    redo: vi.fn(),
    cut: vi.fn(),
    copy: vi.fn(),
    paste: vi.fn(),
    deleteSelection: vi.fn(),
    selectAll: vi.fn(),
    find: vi.fn(),
    replace: vi.fn(),
    runSelectionOrQuery: vi.fn(),
    ...overrides,
  };
}

function makeResultsBridge(
  overrides?: Partial<ResultsCommandBridge>,
): ResultsCommandBridge {
  return {
    canExport: vi.fn().mockReturnValue(false),
    getActiveResultLabel: vi.fn().mockReturnValue("Query 1"),
    export: vi.fn().mockResolvedValue("/tmp/query-1.json"),
    ...overrides,
  };
}

function findMenuEntry(
  tabs: MenuTabDefinition[],
  entryId: string,
): MenuEntry | undefined {
  for (const tab of tabs) {
    const match = findMenuEntryInEntries(tab.sections.flatMap((section) => section.items), entryId);

    if (match) {
      return match;
    }
  }

  return undefined;
}

function findMenuEntryInEntries(
  entries: MenuEntry[],
  entryId: string,
): MenuEntry | undefined {
  for (const entry of entries) {
    if (entry.id === entryId) {
      return entry;
    }

    if (entry.kind === "submenu") {
      const match = findMenuEntryInEntries(
        entry.children.flatMap((section) => section.items),
        entryId,
      );

      if (match) {
        return match;
      }
    }
  }

  return undefined;
}

describe("command registry", () => {
  it("disables project commands when no project is open", () => {
    const menu = buildAppMenuModel(makeCommandContext());

    expect(findMenuEntry(menu, "file.closeProject")).toMatchObject({
      kind: "action",
      disabled: true,
    });
    expect(findMenuEntry(menu, "file.reloadProject")).toMatchObject({
      kind: "action",
      disabled: true,
    });
  });

  it("enables save all when tabs exist and reflects appearance toggles", () => {
    const menu = buildAppMenuModel(
      makeCommandContext({
        tabs: [makeQueryTab()],
        activeTab: makeQueryTab(),
        activeTabId: "tab-1",
        settings: {
          ...DEFAULT_APP_SETTINGS,
          editor: {
            ...DEFAULT_APP_SETTINGS.editor,
            fontSize: 16,
            wordWrap: "on",
            minimap: true,
            lineNumbers: false,
          },
        },
      }),
    );

    expect(findMenuEntry(menu, "file.saveAll")).toMatchObject({
      kind: "action",
      disabled: false,
      shortcut: "Ctrl+Alt+S",
    });
    expect(findMenuEntry(menu, "view.appearance.resetFontSize")).toMatchObject({
      kind: "action",
      disabled: false,
    });
    expect(findMenuEntry(menu, "view.appearance.toggleWordWrap")).toMatchObject({
      kind: "action",
      checked: true,
    });
    expect(findMenuEntry(menu, "view.appearance.toggleMinimap")).toMatchObject({
      kind: "action",
      checked: true,
    });
    expect(findMenuEntry(menu, "view.appearance.toggleLineNumbers")).toMatchObject({
      kind: "action",
      checked: false,
    });
  });

  it("routes query history tool-window commands through tool-window actions", async () => {
    const toggle = vi.fn();
    const move = vi.fn();
    const context = makeCommandContext({
      toolWindows: {
        ...makeCommandContext().toolWindows,
        queryHistory: {
          label: "Query History",
          open: true,
          side: "right",
          floating: false,
        },
      },
      actions: {
        ...makeCommandContext().actions,
        toolWindows: {
          toggle,
          move,
        },
      },
    });

    const menu = buildAppMenuModel(context);
    expect(findMenuEntry(menu, "view.toolWindow.queryHistory.toggle")).toMatchObject({
      kind: "action",
      checked: true,
    });

    await runAppCommand("view.toolWindow.queryHistory.toggle", context);
    await runAppCommand("view.toolWindow.queryHistory.moveLeft", context);

    expect(toggle).toHaveBeenCalledWith("queryHistory");
    expect(move).toHaveBeenCalledWith("queryHistory", "left");
  });

  it("routes diagnostics logs tool-window commands through tool-window actions", async () => {
    const toggle = vi.fn();
    const move = vi.fn();
    const context = makeCommandContext({
      toolWindows: {
        ...makeCommandContext().toolWindows,
        diagnosticsLogs: {
          label: "Diagnostics Logs",
          open: true,
          side: "right",
          floating: false,
        },
      },
      actions: {
        ...makeCommandContext().actions,
        toolWindows: {
          toggle,
          move,
        },
      },
    });

    const menu = buildAppMenuModel(context);
    expect(findMenuEntry(menu, "view.toolWindow.diagnosticsLogs.toggle")).toMatchObject({
      kind: "action",
      checked: true,
    });

    await runAppCommand("view.toolWindow.diagnosticsLogs.toggle", context);
    await runAppCommand("view.toolWindow.diagnosticsLogs.moveLeft", context);

    expect(toggle).toHaveBeenCalledWith("diagnosticsLogs");
    expect(move).toHaveBeenCalledWith("diagnosticsLogs", "left");
  });

  it("routes snippets tool-window commands through tool-window actions", async () => {
    const toggle = vi.fn();
    const move = vi.fn();
    const context = makeCommandContext({
      toolWindows: {
        ...makeCommandContext().toolWindows,
        snippets: {
          label: "Snippets",
          open: true,
          side: "right",
          floating: false,
        },
      },
      actions: {
        ...makeCommandContext().actions,
        toolWindows: {
          toggle,
          move,
        },
      },
    });

    const menu = buildAppMenuModel(context);
    expect(findMenuEntry(menu, "view.toolWindow.snippets.toggle")).toMatchObject({
      kind: "action",
      checked: true,
    });

    await runAppCommand("view.toolWindow.snippets.toggle", context);
    await runAppCommand("view.toolWindow.snippets.moveLeft", context);

    expect(toggle).toHaveBeenCalledWith("snippets");
    expect(move).toHaveBeenCalledWith("snippets", "left");
  });

  it("routes stored variables tool-window commands through tool-window actions", async () => {
    const toggle = vi.fn();
    const move = vi.fn();
    const context = makeCommandContext({
      toolWindows: {
        ...makeCommandContext().toolWindows,
        storedVariables: {
          label: "Stored Variables",
          open: true,
          side: "right",
          floating: false,
        },
      },
      actions: {
        ...makeCommandContext().actions,
        toolWindows: {
          toggle,
          move,
        },
      },
    });

    const menu = buildAppMenuModel(context);
    expect(findMenuEntry(menu, "view.toolWindow.storedVariables.toggle")).toMatchObject({
      kind: "action",
      checked: true,
    });

    await runAppCommand("view.toolWindow.storedVariables.toggle", context);
    await runAppCommand("view.toolWindow.storedVariables.moveLeft", context);

    expect(toggle).toHaveBeenCalledWith("storedVariables");
    expect(move).toHaveBeenCalledWith("storedVariables", "left");
  });

  it("routes run selection through the editor bridge when available", async () => {
    const editor = makeEditorBridge({
      hasSelection: vi.fn().mockReturnValue(true),
      runSelectionOrQuery: vi.fn(),
    });
    const runActiveQuery = vi.fn();
    const context = makeCommandContext({
      activeTab: makeQueryTab(),
      activeTabId: "tab-1",
      tabs: [makeQueryTab()],
      canRunQuery: true,
      editor,
      actions: {
        ...makeCommandContext().actions,
        run: {
          runActiveQuery,
          cancelActiveQuery: vi.fn(),
        },
      },
    });

    await runAppCommand("run.selectionOrQuery", context);

    expect(editor.runSelectionOrQuery).toHaveBeenCalledTimes(1);
    expect(runActiveQuery).not.toHaveBeenCalled();
  });

  it("disables and ignores run commands when the active tab has no connection", async () => {
    const editor = makeEditorBridge({
      runSelectionOrQuery: vi.fn(),
    });
    const runActiveQuery = vi.fn();
    const context = makeCommandContext({
      activeTab: makeQueryTab(),
      activeTabId: "tab-1",
      tabs: [makeQueryTab()],
      canRunQuery: false,
      editor,
      actions: {
        ...makeCommandContext().actions,
        run: {
          runActiveQuery,
          cancelActiveQuery: vi.fn(),
        },
      },
    });
    const menu = buildAppMenuModel(context);

    expect(findMenuEntry(menu, "run.query")).toMatchObject({
      kind: "action",
      disabled: true,
    });
    expect(findMenuEntry(menu, "run.selectionOrQuery")).toMatchObject({
      kind: "action",
      disabled: true,
    });

    await runAppCommand("run.query", context);
    await runAppCommand("run.selectionOrQuery", context);

    expect(runActiveQuery).not.toHaveBeenCalled();
    expect(editor.runSelectionOrQuery).not.toHaveBeenCalled();
  });

  it("enables run commands when the active tab has a connection", () => {
    const tab = makeQueryTab({ connectionId: "conn-1" });
    const menu = buildAppMenuModel(
      makeCommandContext({
        activeTab: tab,
        activeTabId: tab.id,
        tabs: [tab],
        canRunQuery: true,
      }),
    );

    expect(findMenuEntry(menu, "run.query")).toMatchObject({
      kind: "action",
      disabled: false,
    });
    expect(findMenuEntry(menu, "run.selectionOrQuery")).toMatchObject({
      kind: "action",
      disabled: false,
    });
  });

  it("enables selection-only edit commands only when the editor has a selection", () => {
    const menu = buildAppMenuModel(
      makeCommandContext({
        activeTab: makeQueryTab(),
        activeTabId: "tab-1",
        tabs: [makeQueryTab()],
        editor: makeEditorBridge({
          hasSelection: vi.fn().mockReturnValue(false),
        }),
      }),
    );

    expect(findMenuEntry(menu, "edit.undo")).toMatchObject({
      kind: "action",
      disabled: false,
    });
    expect(findMenuEntry(menu, "edit.cut")).toMatchObject({
      kind: "action",
      disabled: true,
    });
    expect(findMenuEntry(menu, "edit.copy")).toMatchObject({
      kind: "action",
      disabled: true,
    });
    expect(findMenuEntry(menu, "edit.delete")).toMatchObject({
      kind: "action",
      disabled: true,
    });
    expect(findMenuEntry(menu, "edit.find")).toMatchObject({
      kind: "action",
      disabled: false,
      shortcut: "Ctrl+F",
    });
    expect(findMenuEntry(menu, "edit.findInFiles")).toMatchObject({
      kind: "action",
      disabled: true,
      shortcut: "Ctrl+Shift+F",
    });
  });

  it("enables find and replace when a project is open and routes it through search actions", async () => {
    const context = makeCommandContext({
      project: {
        rootPath: "/tmp/project-a",
        name: "project-a",
      },
    });
    const menu = buildAppMenuModel(context);

    expect(findMenuEntry(menu, "edit.findInFiles")).toMatchObject({
      kind: "action",
      disabled: false,
    });

    await runAppCommand("edit.findInFiles", context);

    expect(context.actions.search.openFindInFiles).toHaveBeenCalledTimes(1);
  });

  it("builds shortcut sections from command metadata", () => {
    const sections = buildCommandShortcutSections();
    const fileSection = sections.find((section) => section.id === "file");

    expect(fileSection?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          commandId: "file.saveAll",
          label: "Save All",
          shortcut: "Ctrl+Alt+S",
        }),
      ]),
    );
    expect(fileSection?.items.some((item) => item.commandId === "file.settings")).toBe(
      false,
    );
  });

  it("builds recent file and project submenus from settings state", () => {
    const menu = buildAppMenuModel(
      makeCommandContext({
        recentFiles: [
          {
            path: "/tmp/queries/orders.sql",
            name: "orders.sql",
            lastOpenedAt: "2026-03-21T12:00:00.000Z",
          },
        ],
        recentProjects: [
          {
            path: "/tmp/project-a",
            name: "project-a",
            lastOpenedAt: "2026-03-21T11:00:00.000Z",
          },
        ],
      }),
    );

    expect(findMenuEntry(menu, "file.recentFiles")).toMatchObject({
      kind: "submenu",
      disabled: false,
    });
    expect(
      findMenuEntry(
        menu,
        "file.recentFiles.open::%2Ftmp%2Fqueries%2Forders.sql",
      ),
    ).toMatchObject({
      kind: "action",
      label: "orders.sql",
    });
    expect(
      findMenuEntry(menu, "file.recentProjects.open::%2Ftmp%2Fproject-a"),
    ).toMatchObject({
      kind: "action",
      label: "project-a",
    });
  });

  it("enables active-results exports when the results bridge supports them", () => {
    const menu = buildAppMenuModel(
      makeCommandContext({
        results: makeResultsBridge({
          canExport: vi.fn((format: "csv" | "json") => format === "json"),
        }),
      }),
    );

    expect(findMenuEntry(menu, "file.exportResultsCsv")).toMatchObject({
      kind: "action",
      disabled: true,
    });
    expect(findMenuEntry(menu, "file.exportResultsJson")).toMatchObject({
      kind: "action",
      disabled: false,
    });
  });

  it("routes dynamic recent-item commands to the matching context actions", async () => {
    const context = makeCommandContext({
      recentFiles: [
        {
          path: "/tmp/queries/orders.sql",
          name: "orders.sql",
          lastOpenedAt: "2026-03-21T12:00:00.000Z",
        },
      ],
      recentProjects: [
        {
          path: "/tmp/project-a",
          name: "project-a",
          lastOpenedAt: "2026-03-21T11:00:00.000Z",
        },
      ],
    });

    await runAppCommand(
      "file.recentFiles.open::%2Ftmp%2Fqueries%2Forders.sql",
      context,
    );
    await runAppCommand("file.recentProjects.open::%2Ftmp%2Fproject-a", context);

    expect(context.actions.recentFiles.open).toHaveBeenCalledWith(
      "/tmp/queries/orders.sql",
    );
    expect(context.actions.project.openRecent).toHaveBeenCalledWith(
      "/tmp/project-a",
    );
  });

  it("routes results export and help commands through the shared app actions", async () => {
    const context = makeCommandContext({
      results: makeResultsBridge({
        canExport: vi.fn().mockReturnValue(true),
      }),
    });

    await runAppCommand("file.exportResultsCsv", context);
    await runAppCommand("help.documentation", context);
    await runAppCommand("help.gettingStarted", context);
    await runAppCommand("help.whatsNew", context);

    expect(context.actions.file.exportActiveResults).toHaveBeenCalledWith("csv");
    expect(context.actions.help.openDocumentation).toHaveBeenCalledTimes(1);
    expect(context.actions.help.openGettingStarted).toHaveBeenCalledTimes(1);
    expect(context.actions.help.openWhatsNew).toHaveBeenCalledTimes(1);
  });
});
