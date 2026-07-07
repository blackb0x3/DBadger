import { DEFAULT_APP_SETTINGS } from "../settings";
import type {
  AppCommandContext,
  AppCommandDefinition,
  CommandShortcutEntry,
  CommandShortcutSection,
  MenuActionEntry,
  MenuEntry,
  MenuSection,
  MenuSubmenuEntry,
  MenuTabDefinition,
} from "./types";
import type { MenuTabId } from "./types";

const MIN_EDITOR_FONT_SIZE = 12;
const MAX_EDITOR_FONT_SIZE = 24;

type MenuLayoutItem =
  | {
      kind: "command";
      commandId: string;
    }
  | {
      kind: "dynamicSubmenu";
      id: string;
      label: string;
      buildSections: (context: AppCommandContext) => MenuSection[];
    }
  | {
      kind: "submenu";
      id: string;
      label: string;
      sections: MenuLayoutSection[];
    };

interface MenuLayoutSection {
  title?: string;
  items: MenuLayoutItem[];
}

interface MenuLayoutTab {
  id: MenuTabId;
  label: string;
  sections: MenuLayoutSection[];
}

const TOOL_WINDOW_IDS = [
  "projectFiles",
  "databaseSchemas",
  "searchResults",
  "queryHistory",
  "snippets",
  "diagnosticsLogs",
  "storedVariables",
] as const;
const RECENT_FILE_COMMAND_PREFIX = "file.recentFiles.open::";
const RECENT_PROJECT_COMMAND_PREFIX = "file.recentProjects.open::";
const hasEditor = (context: AppCommandContext) =>
  Boolean(context.activeTab && context.editor);
const hasEditorSelection = (context: AppCommandContext) =>
  Boolean(context.activeTab && context.editor?.hasSelection());
const canExportResults = (
  context: AppCommandContext,
  format: "csv" | "json",
) => Boolean(context.results?.canExport(format));

const APP_COMMAND_DEFINITIONS: AppCommandDefinition[] = [
  {
    id: "file.newQueryTab",
    label: "New Query Tab",
    shortcut: "Ctrl+T",
    run: (context) => {
      context.actions.file.newQueryTab();
    },
  },
  {
    id: "file.openFile",
    label: "Open File",
    shortcut: "Ctrl+O",
    run: (context) => {
      context.actions.file.openFile();
    },
  },
  {
    id: "file.openFolder",
    label: "Open Folder",
    run: (context) => {
      context.actions.file.openFolder();
    },
  },
  {
    id: "file.save",
    label: "Save",
    shortcut: "Ctrl+S",
    isEnabled: (context) => Boolean(context.activeTab),
    run: (context) => context.actions.file.save(),
  },
  {
    id: "file.saveAs",
    label: "Save As",
    shortcut: "Ctrl+Shift+S",
    isEnabled: (context) => Boolean(context.activeTab),
    run: (context) => context.actions.file.saveAs(),
  },
  {
    id: "file.saveAll",
    label: "Save All",
    shortcut: "Ctrl+Alt+S",
    isEnabled: (context) => context.tabs.length > 0,
    run: (context) => context.actions.file.saveAll(),
  },
  {
    id: "file.recentFiles.clear",
    label: "Clear Recent Files",
    isEnabled: (context) => context.recentFiles.length > 0,
    run: (context) => context.actions.recentFiles.clear(),
  },
  {
    id: "file.recentProjects.clear",
    label: "Clear Recent Projects",
    isEnabled: (context) => context.recentProjects.length > 0,
    run: (context) => context.actions.project.clearRecent(),
  },
  {
    id: "file.closeProject",
    label: "Close Project",
    isEnabled: (context) => Boolean(context.project),
    run: (context) => {
      context.actions.project.close();
    },
  },
  {
    id: "file.reloadProject",
    label: "Reload Project",
    isEnabled: (context) => Boolean(context.project),
    run: (context) => {
      context.actions.project.reload();
    },
  },
  {
    id: "file.openConnections",
    label: "Data Sources",
    run: (context) => {
      context.actions.dialogs.openConnections();
    },
  },
  {
    id: "file.settings",
    label: "Settings",
    run: (context) => {
      context.actions.dialogs.openSettings();
    },
  },
  {
    id: "file.exportSettings",
    label: "Settings Snapshot",
    run: (context) => context.actions.file.exportSettings(),
  },
  {
    id: "file.exportResultsCsv",
    label: "Active Results as CSV",
    isEnabled: (context) => canExportResults(context, "csv"),
    run: (context) => context.actions.file.exportActiveResults("csv"),
  },
  {
    id: "file.exportResultsJson",
    label: "Active Results as JSON",
    isEnabled: (context) => canExportResults(context, "json"),
    run: (context) => context.actions.file.exportActiveResults("json"),
  },
  {
    id: "file.exit",
    label: "Exit",
    run: (context) => {
      context.actions.dialogs.closeApp();
    },
  },
  {
    id: "edit.undo",
    label: "Undo",
    shortcut: "Ctrl+Z",
    isEnabled: hasEditor,
    run: (context) => {
      context.editor?.undo();
    },
  },
  {
    id: "edit.redo",
    label: "Redo",
    shortcut: "Ctrl+Shift+Z",
    isEnabled: hasEditor,
    run: (context) => {
      context.editor?.redo();
    },
  },
  {
    id: "edit.cut",
    label: "Cut",
    shortcut: "Ctrl+X",
    isEnabled: hasEditorSelection,
    run: (context) => {
      context.editor?.cut();
    },
  },
  {
    id: "edit.copy",
    label: "Copy",
    shortcut: "Ctrl+C",
    isEnabled: hasEditorSelection,
    run: (context) => {
      context.editor?.copy();
    },
  },
  {
    id: "edit.paste",
    label: "Paste",
    shortcut: "Ctrl+V",
    isEnabled: hasEditor,
    run: (context) => {
      context.editor?.paste();
    },
  },
  {
    id: "edit.delete",
    label: "Delete",
    shortcut: "Delete",
    isEnabled: hasEditorSelection,
    run: (context) => {
      context.editor?.deleteSelection();
    },
  },
  {
    id: "edit.selectAll",
    label: "Select All",
    shortcut: "Ctrl+A",
    isEnabled: hasEditor,
    run: (context) => {
      context.editor?.selectAll();
    },
  },
  {
    id: "edit.find",
    label: "Find",
    shortcut: "Ctrl+F",
    isEnabled: hasEditor,
    run: (context) => {
      context.editor?.find();
    },
  },
  {
    id: "edit.replace",
    label: "Replace",
    shortcut: "Ctrl+H",
    isEnabled: hasEditor,
    run: (context) => {
      context.editor?.replace();
    },
  },
  {
    id: "edit.findInFiles",
    label: "Find + Replace",
    shortcut: "Ctrl+Shift+F",
    isEnabled: (context) => Boolean(context.project),
    run: (context) => {
      context.actions.search.openFindInFiles();
    },
  },
  {
    id: "edit.closeCurrentTab",
    label: "Close Current Tab",
    shortcut: "Ctrl+W",
    isEnabled: (context) => Boolean(context.activeTabId),
    run: (context) => context.actions.file.closeActiveTab(),
  },
  {
    id: "view.toolWindow.projectFiles.toggle",
    label: "Show Project Files",
    isChecked: (context) => context.toolWindows.projectFiles.open,
    run: (context) => {
      context.actions.toolWindows.toggle("projectFiles");
    },
  },
  {
    id: "view.toolWindow.projectFiles.moveLeft",
    label: "Move Left",
    isEnabled: (context) =>
      context.toolWindows.projectFiles.floating ||
      context.toolWindows.projectFiles.side !== "left",
    run: (context) => {
      context.actions.toolWindows.move("projectFiles", "left");
    },
  },
  {
    id: "view.toolWindow.projectFiles.moveRight",
    label: "Move Right",
    isEnabled: (context) =>
      context.toolWindows.projectFiles.floating ||
      context.toolWindows.projectFiles.side !== "right",
    run: (context) => {
      context.actions.toolWindows.move("projectFiles", "right");
    },
  },
  {
    id: "view.toolWindow.databaseSchemas.toggle",
    label: "Show Database Schemas",
    isChecked: (context) => context.toolWindows.databaseSchemas.open,
    run: (context) => {
      context.actions.toolWindows.toggle("databaseSchemas");
    },
  },
  {
    id: "view.toolWindow.databaseSchemas.moveLeft",
    label: "Move Left",
    isEnabled: (context) =>
      context.toolWindows.databaseSchemas.floating ||
      context.toolWindows.databaseSchemas.side !== "left",
    run: (context) => {
      context.actions.toolWindows.move("databaseSchemas", "left");
    },
  },
  {
    id: "view.toolWindow.databaseSchemas.moveRight",
    label: "Move Right",
    isEnabled: (context) =>
      context.toolWindows.databaseSchemas.floating ||
      context.toolWindows.databaseSchemas.side !== "right",
    run: (context) => {
      context.actions.toolWindows.move("databaseSchemas", "right");
    },
  },
  {
    id: "view.toolWindow.searchResults.toggle",
    label: "Show Find + Replace",
    isChecked: (context) => context.toolWindows.searchResults.open,
    run: (context) => {
      context.actions.toolWindows.toggle("searchResults");
    },
  },
  {
    id: "view.toolWindow.searchResults.moveLeft",
    label: "Move Left",
    isEnabled: (context) =>
      context.toolWindows.searchResults.floating ||
      context.toolWindows.searchResults.side !== "left",
    run: (context) => {
      context.actions.toolWindows.move("searchResults", "left");
    },
  },
  {
    id: "view.toolWindow.searchResults.moveRight",
    label: "Move Right",
    isEnabled: (context) =>
      context.toolWindows.searchResults.floating ||
      context.toolWindows.searchResults.side !== "right",
    run: (context) => {
      context.actions.toolWindows.move("searchResults", "right");
    },
  },
  {
    id: "view.toolWindow.queryHistory.toggle",
    label: "Show Query History",
    isChecked: (context) => context.toolWindows.queryHistory.open,
    run: (context) => {
      context.actions.toolWindows.toggle("queryHistory");
    },
  },
  {
    id: "view.toolWindow.queryHistory.moveLeft",
    label: "Move Left",
    isEnabled: (context) =>
      context.toolWindows.queryHistory.floating ||
      context.toolWindows.queryHistory.side !== "left",
    run: (context) => {
      context.actions.toolWindows.move("queryHistory", "left");
    },
  },
  {
    id: "view.toolWindow.queryHistory.moveRight",
    label: "Move Right",
    isEnabled: (context) =>
      context.toolWindows.queryHistory.floating ||
      context.toolWindows.queryHistory.side !== "right",
    run: (context) => {
      context.actions.toolWindows.move("queryHistory", "right");
    },
  },
  {
    id: "view.toolWindow.snippets.toggle",
    label: "Show Snippets",
    isChecked: (context) => context.toolWindows.snippets.open,
    run: (context) => {
      context.actions.toolWindows.toggle("snippets");
    },
  },
  {
    id: "view.toolWindow.snippets.moveLeft",
    label: "Move Left",
    isEnabled: (context) =>
      context.toolWindows.snippets.floating ||
      context.toolWindows.snippets.side !== "left",
    run: (context) => {
      context.actions.toolWindows.move("snippets", "left");
    },
  },
  {
    id: "view.toolWindow.snippets.moveRight",
    label: "Move Right",
    isEnabled: (context) =>
      context.toolWindows.snippets.floating ||
      context.toolWindows.snippets.side !== "right",
    run: (context) => {
      context.actions.toolWindows.move("snippets", "right");
    },
  },
  {
    id: "view.toolWindow.diagnosticsLogs.toggle",
    label: "Show Diagnostics Logs",
    isChecked: (context) => context.toolWindows.diagnosticsLogs.open,
    run: (context) => {
      context.actions.toolWindows.toggle("diagnosticsLogs");
    },
  },
  {
    id: "view.toolWindow.diagnosticsLogs.moveLeft",
    label: "Move Left",
    isEnabled: (context) =>
      context.toolWindows.diagnosticsLogs.floating ||
      context.toolWindows.diagnosticsLogs.side !== "left",
    run: (context) => {
      context.actions.toolWindows.move("diagnosticsLogs", "left");
    },
  },
  {
    id: "view.toolWindow.diagnosticsLogs.moveRight",
    label: "Move Right",
    isEnabled: (context) =>
      context.toolWindows.diagnosticsLogs.floating ||
      context.toolWindows.diagnosticsLogs.side !== "right",
    run: (context) => {
      context.actions.toolWindows.move("diagnosticsLogs", "right");
    },
  },
  {
    id: "view.toolWindow.storedVariables.toggle",
    label: "Show Stored Variables",
    isChecked: (context) => context.toolWindows.storedVariables.open,
    run: (context) => {
      context.actions.toolWindows.toggle("storedVariables");
    },
  },
  {
    id: "view.toolWindow.storedVariables.moveLeft",
    label: "Move Left",
    isEnabled: (context) =>
      context.toolWindows.storedVariables.floating ||
      context.toolWindows.storedVariables.side !== "left",
    run: (context) => {
      context.actions.toolWindows.move("storedVariables", "left");
    },
  },
  {
    id: "view.toolWindow.storedVariables.moveRight",
    label: "Move Right",
    isEnabled: (context) =>
      context.toolWindows.storedVariables.floating ||
      context.toolWindows.storedVariables.side !== "right",
    run: (context) => {
      context.actions.toolWindows.move("storedVariables", "right");
    },
  },
  {
    id: "view.appearance.increaseFontSize",
    label: "Increase Font Size",
    isEnabled: (context) => context.settings.editor.fontSize < MAX_EDITOR_FONT_SIZE,
    run: (context) => {
      context.actions.appearance.setFontSize(context.settings.editor.fontSize + 1);
    },
  },
  {
    id: "view.appearance.decreaseFontSize",
    label: "Decrease Font Size",
    isEnabled: (context) => context.settings.editor.fontSize > MIN_EDITOR_FONT_SIZE,
    run: (context) => {
      context.actions.appearance.setFontSize(context.settings.editor.fontSize - 1);
    },
  },
  {
    id: "view.appearance.resetFontSize",
    label: "Reset Font Size",
    isEnabled: (context) =>
      context.settings.editor.fontSize !== DEFAULT_APP_SETTINGS.editor.fontSize,
    run: (context) => {
      context.actions.appearance.resetFontSize();
    },
  },
  {
    id: "view.appearance.toggleWordWrap",
    label: "Word Wrap",
    isChecked: (context) => context.settings.editor.wordWrap === "on",
    run: (context) => {
      context.actions.appearance.toggleWordWrap();
    },
  },
  {
    id: "view.appearance.toggleMinimap",
    label: "Minimap",
    isChecked: (context) => context.settings.editor.minimap,
    run: (context) => {
      context.actions.appearance.toggleMinimap();
    },
  },
  {
    id: "view.appearance.toggleLineNumbers",
    label: "Line Numbers",
    isChecked: (context) => context.settings.editor.lineNumbers,
    run: (context) => {
      context.actions.appearance.toggleLineNumbers();
    },
  },
  {
    id: "run.query",
    label: "Run Query",
    shortcut: "Ctrl+Enter",
    isEnabled: (context) => context.canRunQuery,
    run: (context) => {
      if (!context.canRunQuery) {
        return;
      }

      context.actions.run.runActiveQuery();
    },
  },
  {
    id: "run.selectionOrQuery",
    label: "Run Selection or Current Query",
    isEnabled: (context) => context.canRunQuery,
    run: (context) => {
      if (!context.canRunQuery) {
        return;
      }

      if (context.editor) {
        context.editor.runSelectionOrQuery();
        return;
      }

      context.actions.run.runActiveQuery();
    },
  },
  {
    id: "run.cancel",
    label: "Cancel Query",
    isEnabled: (context) => context.isQueryRunning,
    run: (context) => {
      context.actions.run.cancelActiveQuery();
    },
  },
  {
    id: "help.documentation",
    label: "Documentation",
    run: (context) => context.actions.help.openDocumentation(),
  },
  {
    id: "help.gettingStarted",
    label: "Getting Started",
    run: (context) => context.actions.help.openGettingStarted(),
  },
  {
    id: "help.whatsNew",
    label: "What's New",
    run: (context) => context.actions.help.openWhatsNew(),
  },
  {
    id: "help.keyboardShortcuts",
    label: "Keyboard Shortcuts",
    run: (context) => {
      context.actions.dialogs.openKeyboardShortcuts();
    },
  },
  {
    id: "help.about",
    label: "About DBadger",
    run: (context) => {
      context.actions.dialogs.openAbout();
    },
  },
];

const COMMANDS_BY_ID = new Map(
  APP_COMMAND_DEFINITIONS.map((command) => [command.id, command]),
);

const MENU_LAYOUT: MenuLayoutTab[] = [
  {
    id: "file",
    label: "File",
    sections: [
      {
        items: [
          { kind: "command", commandId: "file.newQueryTab" },
          { kind: "command", commandId: "file.openFile" },
          { kind: "command", commandId: "file.openFolder" },
          {
            kind: "dynamicSubmenu",
            id: "file.recentFiles",
            label: "Recent Files",
            buildSections: buildRecentFilesMenuSections,
          },
          {
            kind: "dynamicSubmenu",
            id: "file.recentProjects",
            label: "Recent Projects",
            buildSections: buildRecentProjectsMenuSections,
          },
        ],
      },
      {
        items: [
          { kind: "command", commandId: "file.save" },
          { kind: "command", commandId: "file.saveAs" },
          { kind: "command", commandId: "file.saveAll" },
        ],
      },
      {
        items: [
          { kind: "command", commandId: "file.closeProject" },
          { kind: "command", commandId: "file.reloadProject" },
        ],
      },
      {
        items: [
          { kind: "command", commandId: "file.openConnections" },
          { kind: "command", commandId: "file.settings" },
        ],
      },
      {
        items: [
          {
            kind: "submenu",
            id: "file.export",
            label: "Export",
            sections: [
              {
                items: [
                  { kind: "command", commandId: "file.exportSettings" },
                  { kind: "command", commandId: "file.exportResultsCsv" },
                  { kind: "command", commandId: "file.exportResultsJson" },
                ],
              },
            ],
          },
          { kind: "command", commandId: "file.exit" },
        ],
      },
    ],
  },
  {
    id: "edit",
    label: "Edit",
    sections: [
      {
        items: [
          { kind: "command", commandId: "edit.undo" },
          { kind: "command", commandId: "edit.redo" },
        ],
      },
      {
        items: [
          { kind: "command", commandId: "edit.cut" },
          { kind: "command", commandId: "edit.copy" },
          { kind: "command", commandId: "edit.paste" },
          { kind: "command", commandId: "edit.delete" },
          { kind: "command", commandId: "edit.selectAll" },
        ],
      },
      {
        items: [
          { kind: "command", commandId: "edit.find" },
          { kind: "command", commandId: "edit.replace" },
          { kind: "command", commandId: "edit.findInFiles" },
        ],
      },
      {
        items: [{ kind: "command", commandId: "edit.closeCurrentTab" }],
      },
    ],
  },
  {
    id: "view",
    label: "View",
    sections: [
      {
        items: [
          {
            kind: "submenu",
            id: "view.toolWindows",
            label: "Tool Windows",
            sections: TOOL_WINDOW_IDS.map((id) => ({
              items: [
                {
                  kind: "submenu",
                  id: `view.toolWindows.${id}`,
                  label: getToolWindowMenuLabel(id),
                  sections: [
                    {
                      items: [
                        {
                          kind: "command",
                          commandId: `view.toolWindow.${id}.toggle`,
                        },
                        {
                          kind: "command",
                          commandId: `view.toolWindow.${id}.moveLeft`,
                        },
                        {
                          kind: "command",
                          commandId: `view.toolWindow.${id}.moveRight`,
                        },
                      ],
                    },
                  ],
                },
              ],
            })),
          },
          {
            kind: "submenu",
            id: "view.appearance",
            label: "Appearance",
            sections: [
              {
                items: [
                  {
                    kind: "command",
                    commandId: "view.appearance.increaseFontSize",
                  },
                  {
                    kind: "command",
                    commandId: "view.appearance.decreaseFontSize",
                  },
                  {
                    kind: "command",
                    commandId: "view.appearance.resetFontSize",
                  },
                ],
              },
              {
                items: [
                  {
                    kind: "command",
                    commandId: "view.appearance.toggleWordWrap",
                  },
                  {
                    kind: "command",
                    commandId: "view.appearance.toggleMinimap",
                  },
                  {
                    kind: "command",
                    commandId: "view.appearance.toggleLineNumbers",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "run",
    label: "Run",
    sections: [
      {
        items: [
          { kind: "command", commandId: "run.query" },
          { kind: "command", commandId: "run.selectionOrQuery" },
          { kind: "command", commandId: "run.cancel" },
        ],
      },
    ],
  },
  {
    id: "help",
    label: "Help",
    sections: [
      {
        items: [
          { kind: "command", commandId: "help.documentation" },
          { kind: "command", commandId: "help.gettingStarted" },
          { kind: "command", commandId: "help.whatsNew" },
        ],
      },
      {
        items: [
          { kind: "command", commandId: "help.keyboardShortcuts" },
          { kind: "command", commandId: "help.about" },
        ],
      },
    ],
  },
];

export function getAppCommand(commandId: string) {
  const command = COMMANDS_BY_ID.get(commandId);

  if (!command) {
    throw new Error(`Unknown command: ${commandId}`);
  }

  return command;
}

export async function runAppCommand(commandId: string, context: AppCommandContext) {
  const dynamicRecentFilePath = decodePrefixedCommand(
    commandId,
    RECENT_FILE_COMMAND_PREFIX,
  );

  if (dynamicRecentFilePath) {
    await context.actions.recentFiles.open(dynamicRecentFilePath);
    return;
  }

  const dynamicRecentProjectPath = decodePrefixedCommand(
    commandId,
    RECENT_PROJECT_COMMAND_PREFIX,
  );

  if (dynamicRecentProjectPath) {
    await context.actions.project.openRecent(dynamicRecentProjectPath);
    return;
  }

  await getAppCommand(commandId).run(context);
}

export function buildAppMenuModel(context: AppCommandContext): MenuTabDefinition[] {
  return MENU_LAYOUT.map((tab) => ({
    id: tab.id,
    label: tab.label,
    sections: tab.sections.map((section) => buildMenuSection(section, context)),
  }));
}

export function buildCommandShortcutSections(): CommandShortcutSection[] {
  return MENU_LAYOUT.map((tab) => ({
    id: tab.id,
    label: tab.label,
    items: collectShortcutEntries(tab.sections),
  })).filter((section) => section.items.length > 0);
}

function buildMenuSection(
  section: MenuLayoutSection,
  context: AppCommandContext,
): MenuSection {
  return {
    title: section.title,
    items: section.items.map((item) => buildMenuEntry(item, context)),
  };
}

function buildMenuEntry(
  item: MenuLayoutItem,
  context: AppCommandContext,
): MenuEntry {
  if (item.kind === "command") {
    const command = getAppCommand(item.commandId);

    const entry: MenuActionEntry = {
      kind: "action",
      id: command.id,
      commandId: command.id,
      label: command.label,
      shortcut: command.shortcut,
      disabled: command.isEnabled ? !command.isEnabled(context) : false,
      checked: command.isChecked?.(context),
    };

    return entry;
  }

  if (item.kind === "dynamicSubmenu") {
    const children = item.buildSections(context);
    const entry: MenuSubmenuEntry = {
      kind: "submenu",
      id: item.id,
      label: item.label,
      disabled: children.length === 0,
      children,
    };
    return entry;
  }

  const children = item.sections.map((section) => buildMenuSection(section, context));
  const entry: MenuSubmenuEntry = {
    kind: "submenu",
    id: item.id,
    label: item.label,
    disabled: !hasEnabledEntries(children),
    children,
  };
  return entry;
}

function hasEnabledEntries(sections: MenuSection[]): boolean {
  return sections.some((section) =>
    section.items.some((item) =>
      item.kind === "action" ? !item.disabled : hasEnabledEntries(item.children),
    ),
  );
}

function buildRecentFilesMenuSections(context: AppCommandContext): MenuSection[] {
  if (context.recentFiles.length === 0) {
    return [
      {
        items: [
          createDisabledMenuAction("file.recentFiles.empty", "No Recent Files"),
        ],
      },
    ];
  }

  return [
    {
      items: context.recentFiles.map((file) => ({
        kind: "action",
        id: `${RECENT_FILE_COMMAND_PREFIX}${encodeURIComponent(file.path)}`,
        commandId: `${RECENT_FILE_COMMAND_PREFIX}${encodeURIComponent(file.path)}`,
        label: file.name,
      })),
    },
    {
      items: [
        buildMenuEntry(
          { kind: "command" as const, commandId: "file.recentFiles.clear" },
          context,
        ) as MenuActionEntry,
      ],
    },
  ];
}

function buildRecentProjectsMenuSections(context: AppCommandContext): MenuSection[] {
  if (context.recentProjects.length === 0) {
    return [
      {
        items: [
          createDisabledMenuAction(
            "file.recentProjects.empty",
            "No Recent Projects",
          ),
        ],
      },
    ];
  }

  return [
    {
      items: context.recentProjects.map((project) => ({
        kind: "action",
        id: `${RECENT_PROJECT_COMMAND_PREFIX}${encodeURIComponent(project.path)}`,
        commandId: `${RECENT_PROJECT_COMMAND_PREFIX}${encodeURIComponent(project.path)}`,
        label: project.name,
      })),
    },
    {
      items: [
        buildMenuEntry(
          { kind: "command" as const, commandId: "file.recentProjects.clear" },
          context,
        ) as MenuActionEntry,
      ],
    },
  ];
}

function createDisabledMenuAction(id: string, label: string): MenuActionEntry {
  return {
    kind: "action",
    id,
    commandId: id,
    label,
    disabled: true,
  };
}

function getToolWindowMenuLabel(id: (typeof TOOL_WINDOW_IDS)[number]) {
  switch (id) {
    case "projectFiles":
      return "Project Files";
    case "databaseSchemas":
      return "Database Schemas";
    case "searchResults":
      return "Find + Replace";
    case "queryHistory":
      return "Query History";
    case "snippets":
      return "Snippets";
    case "diagnosticsLogs":
      return "Diagnostics Logs";
    case "storedVariables":
      return "Stored Variables";
  }
}

function decodePrefixedCommand(commandId: string, prefix: string) {
  if (!commandId.startsWith(prefix)) {
    return null;
  }

  return decodeURIComponent(commandId.slice(prefix.length));
}

function collectShortcutEntries(
  sections: MenuLayoutSection[],
  prefix: string[] = [],
): CommandShortcutEntry[] {
  return sections.flatMap((section) =>
    section.items.flatMap((item) => {
      if (item.kind === "command") {
        const command = getAppCommand(item.commandId);

        if (!command.shortcut) {
          return [];
        }

        return [
          {
            commandId: command.id,
            label:
              prefix.length > 0
                ? `${prefix.join(" > ")} > ${command.label}`
                : command.label,
            shortcut: command.shortcut,
          },
        ];
      }

      if (item.kind === "dynamicSubmenu") {
        return [];
      }

      return collectShortcutEntries(item.sections, [...prefix, item.label]);
    }),
  );
}
