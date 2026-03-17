import {
  APP_COLOR_SCHEME_OPTIONS,
  EDITOR_COLOR_SCHEME_OPTIONS,
} from "./appearance";
import type { AppSettingsPath } from "../types";

export interface SettingsChoiceOption {
  value: boolean | number | string;
  title: string;
  description: string;
}

export interface SettingsChoiceFieldDefinition {
  kind: "choice";
  id: string;
  label: string;
  description?: string;
  path: AppSettingsPath;
  options: SettingsChoiceOption[];
  control?: "cards" | "select";
}

export interface SettingsNumberFieldDefinition {
  kind: "number";
  id: string;
  label: string;
  description?: string;
  path: AppSettingsPath;
  min: number;
  max: number;
  step: number;
}

export type SettingsFieldDefinition =
  | SettingsChoiceFieldDefinition
  | SettingsNumberFieldDefinition;

export interface SettingsSectionDefinition {
  id: string;
  title: string;
  description?: string;
  fields: SettingsFieldDefinition[];
}

export interface SettingsCategoryNode {
  kind: "category";
  id: string;
  title: string;
  description: string;
  keywords?: string[];
  children: SettingsTreeNode[];
}

export interface SettingsPageNode {
  kind: "page";
  id: string;
  title: string;
  description: string;
  keywords?: string[];
  sections: SettingsSectionDefinition[];
}

export type SettingsTreeNode = SettingsCategoryNode | SettingsPageNode;

export const SETTINGS_TREE: SettingsTreeNode[] = [
  {
    kind: "category",
    id: "workspace",
    title: "Workspace",
    description:
      "Configure how DBadger behaves around query tabs and workspace-level navigation.",
    keywords: ["tabs", "keyboard", "navigation", "workspace"],
    children: [
      {
        kind: "category",
        id: "workspace.tabs",
        title: "Tabs",
        description:
          "Control how keyboard navigation moves between open query tabs.",
        keywords: ["tab", "keyboard", "switching", "cycle", "previous"],
        children: [
          {
            kind: "page",
            id: "workspace.tabs.switching",
            title: "Keyboard tab switching",
            description:
              "Choose how DBadger should move between query tabs when you press Ctrl+Tab or Cmd+Tab.",
            keywords: ["ctrl tab", "cmd tab", "switch tabs", "history"],
            sections: [
              {
                id: "workspace.tabs.switching.mode",
                title: "Switching mode",
                description: "Pick the tab traversal strategy used by keyboard shortcuts.",
                fields: [
                  {
                    kind: "choice",
                    id: "workspace.tabs.switching.mode.value",
                    label: "Mode",
                    path: "workspace.tabSwitchingMode",
                    options: [
                      {
                        value: "cycle",
                        title: "Cycle in order",
                        description: "Move through open tabs from left to right, then wrap.",
                      },
                      {
                        value: "lastViewed",
                        title: "Jump to previous tab",
                        description: "Swap back to the most recently focused tab, similar to app switching.",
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
        kind: "category",
        id: "workspace.session",
        title: "Session",
        description:
          "Choose what DBadger restores automatically when it starts.",
        keywords: ["restore", "session", "launch", "project", "scratchpad"],
        children: [
          {
            kind: "page",
            id: "workspace.session.restore",
            title: "Session restore",
            description:
              "Control whether DBadger should reopen the previous project and scratchpad session on launch.",
            keywords: ["restore previous session", "launch", "scratchpads"],
            sections: [
              {
                id: "workspace.session.restore.behavior",
                title: "Startup behavior",
                description: "Decide whether DBadger should restore the last session automatically.",
                fields: [
                  {
                    kind: "choice",
                    id: "workspace.session.restore.behavior.value",
                    label: "Restore previous session",
                    path: "workspace.restoreSessionOnLaunch",
                    options: [
                      {
                        value: true,
                        title: "Restore previous session",
                        description: "Reopen the last project and scratchpad tabs when DBadger starts.",
                      },
                      {
                        value: false,
                        title: "Start fresh",
                        description: "Open DBadger without restoring the previous workspace session.",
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
        kind: "category",
        id: "workspace.connections",
        title: "Connections",
        description:
          "Control how DBadger remembers active connections and assigns them to new tabs.",
        keywords: ["connection", "remember", "new tab", "active"],
        children: [
          {
            kind: "page",
            id: "workspace.connections.defaults",
            title: "Connection defaults",
            description:
              "Choose whether the active connection should be remembered and how new query tabs pick a connection.",
            keywords: ["remember active connection", "new tab connection"],
            sections: [
              {
                id: "workspace.connections.defaults.restore",
                title: "Startup connection",
                description: "Choose whether DBadger should restore the last active connection on launch.",
                fields: [
                  {
                    kind: "choice",
                    id: "workspace.connections.defaults.restore.value",
                    label: "Remember active connection",
                    path: "workspace.rememberActiveConnection",
                    options: [
                      {
                        value: true,
                        title: "Remember active connection",
                        description: "Restore the last active connection when it still exists.",
                      },
                      {
                        value: false,
                        title: "Pick the first saved connection",
                        description: "Use the first saved connection on startup instead of restoring the previous one.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "workspace.connections.defaults.new-tab",
                title: "New tab connection",
                description: "Choose how a new scratch query tab gets its initial connection.",
                fields: [
                  {
                    kind: "choice",
                    id: "workspace.connections.defaults.new-tab.value",
                    label: "New tab connection mode",
                    path: "workspace.defaultNewTabConnectionMode",
                    options: [
                      {
                        value: "active",
                        title: "Use active connection",
                        description: "Assign the current active connection to each new scratch tab.",
                      },
                      {
                        value: "none",
                        title: "Start without a connection",
                        description: "Open new scratch tabs unassigned so you choose a connection manually.",
                      },
                    ],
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
    kind: "category",
    id: "editor",
    title: "Editor",
    description:
      "Tune how the SQL editor presents queries while you write and inspect them.",
    keywords: ["editor", "monaco", "display", "wrap"],
    children: [
      {
        kind: "category",
        id: "editor.display",
        title: "Display",
        description: "Adjust how query text is displayed in the editor viewport.",
        keywords: ["wrap", "display", "lines", "editor"],
        children: [
          {
            kind: "page",
            id: "editor.display.word-wrap",
            title: "Word wrap",
            description:
              "Keep long queries on one line or fold them inside the available editor width.",
            keywords: ["word wrap", "long lines", "horizontal scroll"],
            sections: [
              {
                id: "editor.display.word-wrap.mode",
                title: "Wrapping behavior",
                description: "Choose whether long query lines wrap within the editor viewport.",
                fields: [
                  {
                    kind: "choice",
                    id: "editor.display.word-wrap.mode.value",
                    label: "Wrap mode",
                    path: "editor.wordWrap",
                    options: [
                      {
                        value: "off",
                        title: "No wrap",
                        description: "Preserve long lines and rely on horizontal scrolling.",
                      },
                      {
                        value: "on",
                        title: "Wrap long lines",
                        description: "Fold wide queries inside the editor viewport.",
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            kind: "page",
            id: "editor.display.typography",
            title: "Typography",
            description:
              "Adjust the Monaco editor text size and line spacing.",
            keywords: ["font size", "line height", "monaco", "editor"],
            sections: [
              {
                id: "editor.display.typography.text",
                title: "Text metrics",
                description: "Choose the editor font size and line height used while writing queries.",
                fields: [
                  {
                    kind: "number",
                    id: "editor.display.typography.text.font-size",
                    label: "Font size",
                    path: "editor.fontSize",
                    min: 12,
                    max: 24,
                    step: 1,
                  },
                  {
                    kind: "number",
                    id: "editor.display.typography.text.line-height",
                    label: "Line height",
                    path: "editor.lineHeight",
                    min: 18,
                    max: 36,
                    step: 1,
                  },
                ],
              },
            ],
          },
          {
            kind: "page",
            id: "editor.display.extras",
            title: "Editor extras",
            description:
              "Turn Monaco editor features on or off without changing the overall visual theme.",
            keywords: ["minimap", "ligatures", "editor features"],
            sections: [
              {
                id: "editor.display.extras.features",
                title: "Optional features",
                description: "Choose which editor helpers should stay visible.",
                fields: [
                  {
                    kind: "choice",
                    id: "editor.display.extras.features.minimap",
                    label: "Minimap",
                    path: "editor.minimap",
                    options: [
                      {
                        value: true,
                        title: "Show minimap",
                        description: "Display a small code overview strip at the side of the editor.",
                      },
                      {
                        value: false,
                        title: "Hide minimap",
                        description: "Keep the editor focused on the main text area.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "editor.display.extras.features.ligatures",
                    label: "Font ligatures",
                    path: "editor.fontLigatures",
                    options: [
                      {
                        value: true,
                        title: "Enable ligatures",
                        description: "Use typographic ligatures when the current editor font supports them.",
                      },
                      {
                        value: false,
                        title: "Disable ligatures",
                        description: "Render each character separately for a more literal code display.",
                      },
                    ],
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
    kind: "category",
    id: "results",
    title: "Results",
    description:
      "Control how result sets are rendered and how much data is loaded into the workspace.",
    keywords: ["results", "table", "columns", "row limit", "execution"],
    children: [
      {
        kind: "category",
        id: "results.table-display",
        title: "Table display",
        description: "Choose how SQL result tables present columns and metadata.",
        keywords: ["columns", "types", "headers", "table"],
        children: [
          {
            kind: "page",
            id: "results.table-display.column-headers",
            title: "Column headers",
            description:
              "Decide whether SQL result tables show data-type annotations under each column name.",
            keywords: ["column headers", "types", "nullability"],
            sections: [
              {
                id: "results.table-display.column-headers.visibility",
                title: "Header metadata",
                description: "Choose how much detail appears in the result table headers.",
                fields: [
                  {
                    kind: "choice",
                    id: "results.table-display.column-headers.visibility.value",
                    label: "Column type metadata",
                    path: "results.showColumnTypes",
                    options: [
                      {
                        value: true,
                        title: "Show data types",
                        description: "Display the column type and nullability under each header.",
                      },
                      {
                        value: false,
                        title: "Hide data types",
                        description: "Keep headers compact with just the column name.",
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
        kind: "category",
        id: "results.execution",
        title: "Execution",
        description: "Set limits that keep query execution responsive inside the desktop workspace.",
        keywords: ["row limit", "execution", "performance", "queries"],
        children: [
          {
            kind: "page",
            id: "results.execution.row-limit",
            title: "Row limit",
            description:
              "Cap the number of rows returned from each query to balance responsiveness and detail.",
            keywords: ["limit", "rows", "performance"],
            sections: [
              {
                id: "results.execution.row-limit.value",
                title: "Maximum rows",
                description: "Select how many rows DBadger should request for each result set.",
                fields: [
                  {
                    kind: "number",
                    id: "results.execution.row-limit.value.option",
                    label: "Row limit",
                    path: "results.rowLimit",
                    min: 500,
                    max: 10000,
                    step: 1,
                  },
                ],
              },
            ],
          },
          {
            kind: "page",
            id: "results.execution.opening",
            title: "Result opening behavior",
            description:
              "Choose which pane opens first after a query completes and whether output format changes become your new defaults.",
            keywords: ["logs", "first result", "remember view", "format"],
            sections: [
              {
                id: "results.execution.opening.pane",
                title: "Initial pane",
                description: "Pick which area should open first when a query returns both results and logs.",
                fields: [
                  {
                    kind: "choice",
                    id: "results.execution.opening.pane.value",
                    label: "Initial active pane",
                    path: "results.initialActivePane",
                    options: [
                      {
                        value: "firstResult",
                        title: "Open the first result set",
                        description: "Start on the first result set and let logs stay available as a secondary tab.",
                      },
                      {
                        value: "logs",
                        title: "Open logs when present",
                        description: "Jump straight to logs first when the execution returned log output.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "results.execution.opening.remember-format",
                title: "Remember output format choices",
                description: "Choose whether manual result view switches should become the new saved default for that database.",
                fields: [
                  {
                    kind: "choice",
                    id: "results.execution.opening.remember-format.value",
                    label: "Remember last output format",
                    path: "results.rememberLastOutputFormat",
                    options: [
                      {
                        value: true,
                        title: "Persist manual format changes",
                        description: "Save the last output format you pick so future results for that database start there.",
                      },
                      {
                        value: false,
                        title: "Keep format changes temporary",
                        description: "Use manual format switches only for the current result set.",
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
        kind: "category",
        id: "results.output-format",
        title: "Output format",
        description: "Choose which result view DBadger opens first for each database type.",
        keywords: ["json", "graph", "default view", "neo4j", "mongodb"],
        children: [
          {
            kind: "page",
            id: "results.output-format.defaults",
            title: "Default output formats",
            description:
              "Set the preferred initial renderer for each database type. You can still switch views per result set after a query runs.",
            keywords: ["default output", "table", "json", "graph", "renderer"],
            sections: [
              {
                id: "results.output-format.defaults.sql",
                title: "SQL databases",
                description: "Pick the default view for relational query results.",
                fields: [
                  {
                    kind: "choice",
                    id: "results.output-format.defaults.postgresql.value",
                    label: "PostgreSQL",
                    path: "results.defaultOutputFormats.postgresql",
                    options: [
                      {
                        value: "table",
                        title: "Table view",
                        description: "Open PostgreSQL results in the row-and-column grid by default.",
                      },
                      {
                        value: "json",
                        title: "JSON view",
                        description: "Open PostgreSQL results as a JSON array of row objects.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "results.output-format.defaults.sqlite.value",
                    label: "SQLite",
                    path: "results.defaultOutputFormats.sqlite",
                    options: [
                      {
                        value: "table",
                        title: "Table view",
                        description: "Open SQLite results in the row-and-column grid by default.",
                      },
                      {
                        value: "json",
                        title: "JSON view",
                        description: "Open SQLite results as a JSON array of row objects.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "results.output-format.defaults.azuresql.value",
                    label: "Azure SQL",
                    path: "results.defaultOutputFormats.azuresql",
                    options: [
                      {
                        value: "table",
                        title: "Table view",
                        description: "Open Azure SQL results in the row-and-column grid by default.",
                      },
                      {
                        value: "json",
                        title: "JSON view",
                        description: "Open Azure SQL results as a JSON array of row objects.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "results.output-format.defaults.documents",
                title: "Document and graph databases",
                description: "Pick the default structured view for document and graph query results.",
                fields: [
                  {
                    kind: "choice",
                    id: "results.output-format.defaults.mongodb.value",
                    label: "MongoDB",
                    path: "results.defaultOutputFormats.mongodb",
                    options: [
                      {
                        value: "json",
                        title: "JSON view",
                        description: "Open MongoDB results in the JSON document tree by default.",
                      },
                      {
                        value: "table",
                        title: "Table view",
                        description: "Open flat MongoDB documents in a tabular preview when possible.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "results.output-format.defaults.neo4j.value",
                    label: "Neo4j",
                    path: "results.defaultOutputFormats.neo4j",
                    options: [
                      {
                        value: "graph",
                        title: "Graph view",
                        description: "Open Neo4j results as nodes and relationships when graph data is available.",
                      },
                      {
                        value: "json",
                        title: "JSON view",
                        description: "Open Neo4j results in the JSON document tree by default.",
                      },
                      {
                        value: "table",
                        title: "Table view",
                        description: "Open flat Neo4j result rows in a structured table when possible.",
                      },
                    ],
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
    kind: "category",
    id: "layout",
    title: "Layout",
    description:
      "Tune how the workspace is arranged, including the navigator panel width.",
    keywords: ["layout", "navigator", "sidebar", "panel width"],
    children: [
      {
        kind: "category",
        id: "layout.navigator",
        title: "Navigator",
        description: "Control the footprint of the project and schema navigator.",
        keywords: ["navigator", "sidebar", "width", "left panel"],
        children: [
          {
            kind: "page",
            id: "layout.navigator.width",
            title: "Panel width",
            description:
              "Choose the default startup width for the left navigator pane. Dragging the splitter still persists the exact width you leave it at.",
            keywords: ["panel width", "splitter", "ratio", "sidebar width"],
            sections: [
              {
                id: "layout.navigator.width.presets",
                title: "Startup width",
                description: "Select a preset startup width for the navigator pane.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.navigator.width.presets.value",
                    label: "Navigator width",
                    path: "layout.navigatorPaneRatio",
                    options: [
                      {
                        value: 0.175,
                        title: "Compact",
                        description: "Favors the editor and results area.",
                      },
                      {
                        value: 0.2,
                        title: "Balanced",
                        description: "Leaves a bit more room for project and schema names.",
                      },
                      {
                        value: 0.22,
                        title: "Comfortable",
                        description: "Gives the navigator more breathing room on startup.",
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
        kind: "category",
        id: "layout.editor-results",
        title: "Editor and results",
        description: "Choose how much space the query editor and results panel get on startup.",
        keywords: ["editor", "results", "split", "ratio", "pane"],
        children: [
          {
            kind: "page",
            id: "layout.editor-results.split",
            title: "Editor/results split",
            description:
              "Choose the default startup split between the query editor and the results panel.",
            keywords: ["editor results split", "startup ratio"],
            sections: [
              {
                id: "layout.editor-results.split.presets",
                title: "Startup split",
                description: "Select a preset vertical split for the editor and results stack.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.editor-results.split.presets.value",
                    label: "Editor/results ratio",
                    path: "layout.editorResultsPaneRatio",
                    options: [
                      {
                        value: 0.44,
                        title: "Results first",
                        description: "Give the results panel more room on startup.",
                      },
                      {
                        value: 0.56,
                        title: "Balanced",
                        description: "Use the current editor/results split as the startup default.",
                      },
                      {
                        value: 0.68,
                        title: "Editor first",
                        description: "Keep more height available for writing longer queries.",
                      },
                    ],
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
    kind: "category",
    id: "notifications",
    title: "Notifications",
    description:
      "Control how long status messages stay visible and how many toasts can stack at once.",
    keywords: ["toast", "notifications", "duration", "messages"],
    children: [
      {
        kind: "category",
        id: "notifications.toasts",
        title: "Toasts",
        description: "Tune the toast queue and timing behavior.",
        keywords: ["toast", "queue", "duration"],
        children: [
          {
            kind: "page",
            id: "notifications.toasts.behavior",
            title: "Toast behavior",
            description:
              "Set the toast queue length and the default auto-dismiss duration for success and error messages.",
            keywords: ["toast timing", "max visible", "success", "error"],
            sections: [
              {
                id: "notifications.toasts.behavior.queue",
                title: "Queue",
                description: "Choose how many toasts can stay visible at the same time.",
                fields: [
                  {
                    kind: "number",
                    id: "notifications.toasts.behavior.queue.max-visible",
                    label: "Maximum visible toasts",
                    path: "notifications.maxVisibleToasts",
                    min: 1,
                    max: 10,
                    step: 1,
                  },
                ],
              },
              {
                id: "notifications.toasts.behavior.duration",
                title: "Auto-dismiss timing",
                description: "Choose how long success and error toasts should remain visible by default.",
                fields: [
                  {
                    kind: "number",
                    id: "notifications.toasts.behavior.duration.success",
                    label: "Success/info toast duration",
                    path: "notifications.successToastDurationMs",
                    min: 1000,
                    max: 20000,
                    step: 100,
                  },
                  {
                    kind: "number",
                    id: "notifications.toasts.behavior.duration.error",
                    label: "Error toast duration",
                    path: "notifications.errorToastDurationMs",
                    min: 1000,
                    max: 30000,
                    step: 100,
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
    kind: "category",
    id: "appearance",
    title: "Appearance",
    description:
      "Choose the overall app colour scheme and the Monaco editor scheme used in query and results editors.",
    keywords: ["appearance", "theme", "colour scheme", "editor theme", "visual studio", "jetbrains"],
    children: [
      {
        kind: "category",
        id: "appearance.color-schemes",
        title: "Colour schemes",
        description: "Pick separate palettes for the app chrome and editor surfaces.",
        keywords: ["colour schemes", "theme", "appearance", "dropdown"],
        children: [
          {
            kind: "page",
            id: "appearance.color-schemes.selection",
            title: "App and editor colour schemes",
            description:
              "Select one scheme for the app shell and another for the Monaco editors used in the query editor and raw JSON results view.",
            keywords: ["app theme", "editor theme", "visual studio", "jetbrains darcula"],
            sections: [
              {
                id: "appearance.color-schemes.selection.app",
                title: "App colour scheme",
                description: "Choose the palette for navigation, panels, dialogs, and controls.",
                fields: [
                  {
                    kind: "choice",
                    id: "appearance.color-schemes.selection.app.value",
                    label: "App colour scheme",
                    path: "appearance.appColorScheme",
                    options: APP_COLOR_SCHEME_OPTIONS,
                    control: "select",
                  },
                ],
              },
              {
                id: "appearance.color-schemes.selection.editor",
                title: "Editor colour scheme",
                description:
                  "Choose the Monaco theme used in the query editor and raw result editors.",
                fields: [
                  {
                    kind: "choice",
                    id: "appearance.color-schemes.selection.editor.value",
                    label: "Editor colour scheme",
                    path: "appearance.editorColorScheme",
                    options: EDITOR_COLOR_SCHEME_OPTIONS,
                    control: "select",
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
    kind: "category",
    id: "project",
    title: "Project",
    description:
      "Choose how the project browser filters files and whether expanded folders should be restored.",
    keywords: ["project", "files", "hidden", "folders", "restore"],
    children: [
      {
        kind: "category",
        id: "project.browser",
        title: "Browser",
        description: "Configure the project tree shown in the navigator.",
        keywords: ["browser", "tree", "hidden files", "query files"],
        children: [
          {
            kind: "page",
            id: "project.browser.files",
            title: "Project browser files",
            description:
              "Control which files appear in the project tree and whether expanded folders are restored on launch.",
            keywords: ["hidden files", "query files", "expanded folders"],
            sections: [
              {
                id: "project.browser.files.visibility",
                title: "File visibility",
                description: "Choose how aggressively the project tree should filter filesystem entries.",
                fields: [
                  {
                    kind: "choice",
                    id: "project.browser.files.visibility.hidden",
                    label: "Hidden files",
                    path: "project.showHiddenFiles",
                    options: [
                      {
                        value: true,
                        title: "Show hidden files",
                        description: "Include dotfiles and hidden directories in the project tree.",
                      },
                      {
                        value: false,
                        title: "Hide hidden files",
                        description: "Exclude dotfiles and hidden directories from the project tree.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "project.browser.files.visibility.filter",
                    label: "Project file filter",
                    path: "project.fileFilterMode",
                    options: [
                      {
                        value: "all",
                        title: "Show all files",
                        description: "Display all files in the current project tree.",
                      },
                      {
                        value: "queryFiles",
                        title: "Show query files only",
                        description: "Show only folders plus files matching DBadger query-file extensions.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "project.browser.files.restore",
                title: "Folder restore",
                description: "Choose whether expanded project folders should be remembered across launches.",
                fields: [
                  {
                    kind: "choice",
                    id: "project.browser.files.restore.value",
                    label: "Restore expanded folders",
                    path: "project.restoreExpandedFolders",
                    options: [
                      {
                        value: true,
                        title: "Remember expanded folders",
                        description: "Restore expanded project folders for the active project when DBadger starts.",
                      },
                      {
                        value: false,
                        title: "Start with the root only",
                        description: "Open the project tree in its default collapsed state on launch.",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];

export function getDefaultSettingsNodeId() {
  return SETTINGS_TREE[0]?.id ?? "";
}

export function findSettingsNode(
  nodes: SettingsTreeNode[],
  nodeId: string,
): SettingsTreeNode | undefined {
  for (const node of nodes) {
    if (node.id === nodeId) {
      return node;
    }

    if (node.kind === "category") {
      const match = findSettingsNode(node.children, nodeId);
      if (match) {
        return match;
      }
    }
  }

  return undefined;
}

export function findSettingsNodePath(
  nodes: SettingsTreeNode[],
  nodeId: string,
): string[] {
  for (const node of nodes) {
    if (node.id === nodeId) {
      return [node.id];
    }

    if (node.kind === "category") {
      const childPath = findSettingsNodePath(node.children, nodeId);
      if (childPath.length > 0) {
        return [node.id, ...childPath];
      }
    }
  }

  return [];
}

export function collectSettingsNodeIds(nodes: SettingsTreeNode[]): string[] {
  return nodes.flatMap((node) =>
    node.kind === "category"
      ? [node.id, ...collectSettingsNodeIds(node.children)]
      : [node.id],
  );
}

export function collectCategoryIds(nodes: SettingsTreeNode[]): string[] {
  return nodes.flatMap((node) =>
    node.kind === "category"
      ? [node.id, ...collectCategoryIds(node.children)]
      : [],
  );
}

export function filterSettingsTree(
  nodes: SettingsTreeNode[],
  query: string,
): SettingsTreeNode[] {
  const trimmed = query.trim().toLowerCase();
  if (trimmed.length === 0) {
    return nodes;
  }

  const filtered: SettingsTreeNode[] = [];

  for (const node of nodes) {
    if (node.kind === "page") {
      if (matchesQuery(node, trimmed)) {
        filtered.push(node);
      }
      continue;
    }

    const children = filterSettingsTree(node.children, trimmed);
    if (matchesQuery(node, trimmed)) {
      filtered.push(node);
      continue;
    }

    if (children.length > 0) {
      filtered.push({ ...node, children });
    }
  }

  return filtered;
}

function matchesQuery(node: SettingsTreeNode, query: string) {
  const pageText =
    node.kind === "page"
      ? node.sections
          .flatMap((section) => [
            section.title,
            section.description ?? "",
            ...section.fields.flatMap((field) => [
              field.label,
              field.description ?? "",
              ...(field.kind === "choice"
                ? field.options.flatMap((option) => [
                    option.title,
                    option.description,
                  ])
                : [`${field.min}`, `${field.max}`, `${field.step}`]),
            ]),
          ])
          .join(" ")
      : "";

  const haystack = [
    node.title,
    node.description,
    ...(node.keywords ?? []),
    pageText,
  ].join(" ").toLowerCase();

  return haystack.includes(query);
}
