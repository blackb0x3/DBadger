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
                description: "Choose which workspace state DBadger should restore automatically on launch.",
                fields: [
                  {
                    kind: "choice",
                    id: "workspace.session.restore.behavior.project",
                    label: "Restore previous project",
                    path: "workspace.restoreProjectOnLaunch",
                    options: [
                      {
                        value: true,
                        title: "Restore previous project",
                        description: "Reopen the last active project when DBadger starts.",
                      },
                      {
                        value: false,
                        title: "Start without a project",
                        description: "Launch DBadger without automatically reopening the previous project.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "workspace.session.restore.behavior.scratchpad",
                    label: "Restore scratchpad tabs",
                    path: "workspace.restoreScratchpadOnLaunch",
                    options: [
                      {
                        value: true,
                        title: "Restore scratchpad tabs",
                        description: "Reopen the previous scratchpad tabs when DBadger starts.",
                      },
                      {
                        value: false,
                        title: "Start with a fresh scratchpad",
                        description: "Launch DBadger without restoring the previous scratchpad tab set.",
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
        id: "workspace.safety",
        title: "Safety",
        description:
          "Control how aggressively DBadger asks for confirmation before closing tabs or the window.",
        keywords: ["close", "confirm", "dirty tabs", "window"],
        children: [
          {
            kind: "page",
            id: "workspace.safety.confirmation",
            title: "Close confirmations",
            description:
              "Choose when DBadger should prompt before closing unsaved tabs or the entire app window.",
            keywords: ["unsaved", "confirm close", "window close"],
            sections: [
              {
                id: "workspace.safety.confirmation.tabs",
                title: "Dirty tabs",
                description: "Choose whether unsaved file tabs should ask for confirmation before they close.",
                fields: [
                  {
                    kind: "choice",
                    id: "workspace.safety.confirmation.tabs.value",
                    label: "Confirm before closing dirty tabs",
                    path: "workspace.confirmBeforeClosingDirtyTabs",
                    options: [
                      {
                        value: true,
                        title: "Ask before closing dirty tabs",
                        description: "Prompt to save, discard, or cancel when closing a file tab with unsaved changes.",
                      },
                      {
                        value: false,
                        title: "Close dirty tabs immediately",
                        description: "Discard unsaved file-tab changes without showing a close confirmation.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "workspace.safety.confirmation.window",
                title: "Window close",
                description: "Choose whether closing the app window should require an extra confirmation step.",
                fields: [
                  {
                    kind: "choice",
                    id: "workspace.safety.confirmation.window.value",
                    label: "Confirm before closing the window",
                    path: "workspace.confirmBeforeClosingWindow",
                    options: [
                      {
                        value: true,
                        title: "Ask before closing the window",
                        description: "Show a confirmation dialog before DBadger closes the current window.",
                      },
                      {
                        value: false,
                        title: "Close the window immediately",
                        description: "Skip the extra window-close confirmation when no dirty-tab protection is needed.",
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
            id: "editor.display.guides",
            title: "Editor guides",
            description:
              "Control line numbers, whitespace markers, and how far the editor scrolls past the final line.",
            keywords: ["line numbers", "whitespace", "scroll", "display"],
            sections: [
              {
                id: "editor.display.guides.markers",
                title: "Markers and guides",
                description: "Choose which alignment and spacing guides stay visible while editing queries.",
                fields: [
                  {
                    kind: "choice",
                    id: "editor.display.guides.markers.line-numbers",
                    label: "Line numbers",
                    path: "editor.lineNumbers",
                    options: [
                      {
                        value: true,
                        title: "Show line numbers",
                        description: "Keep a line-number gutter visible beside the query editor.",
                      },
                      {
                        value: false,
                        title: "Hide line numbers",
                        description: "Remove the line-number gutter for a cleaner text-only editor.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "editor.display.guides.markers.whitespace",
                    label: "Whitespace markers",
                    path: "editor.renderWhitespace",
                    control: "select",
                    options: [
                      {
                        value: "none",
                        title: "Never show whitespace",
                        description: "Hide whitespace markers entirely.",
                      },
                      {
                        value: "selection",
                        title: "Show in selection",
                        description: "Reveal whitespace markers only inside the current selection.",
                      },
                      {
                        value: "boundary",
                        title: "Show boundary spaces",
                        description: "Show markers around trailing and boundary whitespace without filling every gap.",
                      },
                      {
                        value: "all",
                        title: "Show all whitespace",
                        description: "Render whitespace markers for every space and tab in the editor.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "editor.display.guides.markers.scroll-beyond-last-line",
                    label: "Scroll past the last line",
                    path: "editor.scrollBeyondLastLine",
                    options: [
                      {
                        value: true,
                        title: "Allow extra bottom scroll",
                        description: "Keep some empty space below the last query line when scrolling.",
                      },
                      {
                        value: false,
                        title: "Stop at the last line",
                        description: "Keep the editor viewport anchored to the final query line.",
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
      {
        kind: "category",
        id: "editor.formatting",
        title: "Formatting",
        description: "Choose how Monaco indents and aligns query text as you edit.",
        keywords: ["tabs", "spaces", "indent", "formatting"],
        children: [
          {
            kind: "page",
            id: "editor.formatting.indentation",
            title: "Indentation",
            description:
              "Set the tab width and whether the editor inserts tab characters or spaces.",
            keywords: ["tab size", "spaces", "tabs", "indent style"],
            sections: [
              {
                id: "editor.formatting.indentation.width",
                title: "Indent width",
                description: "Choose how many columns a tab stop should occupy in the editor.",
                fields: [
                  {
                    kind: "number",
                    id: "editor.formatting.indentation.width.value",
                    label: "Tab size",
                    path: "editor.tabSize",
                    min: 1,
                    max: 8,
                    step: 1,
                  },
                ],
              },
              {
                id: "editor.formatting.indentation.style",
                title: "Indent style",
                description: "Choose whether pressing Tab inserts spaces or real tab characters.",
                fields: [
                  {
                    kind: "choice",
                    id: "editor.formatting.indentation.style.value",
                    label: "Indent using",
                    path: "editor.insertSpaces",
                    options: [
                      {
                        value: true,
                        title: "Spaces",
                        description: "Insert spaces when indenting or pressing Tab.",
                      },
                      {
                        value: false,
                        title: "Tabs",
                        description: "Insert literal tab characters when indenting or pressing Tab.",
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
          {
            kind: "page",
            id: "results.table-display.rows",
            title: "Row numbers",
            description:
              "Choose whether table results display a row-number gutter at the start of each row.",
            keywords: ["row numbers", "table gutter", "result rows"],
            sections: [
              {
                id: "results.table-display.rows.visibility",
                title: "Row-number gutter",
                description: "Choose whether query result tables should show row numbers.",
                fields: [
                  {
                    kind: "choice",
                    id: "results.table-display.rows.visibility.value",
                    label: "Show row numbers",
                    path: "results.showRowNumbers",
                    options: [
                      {
                        value: true,
                        title: "Show row numbers",
                        description: "Display a leading row-number column for table results.",
                      },
                      {
                        value: false,
                        title: "Hide row numbers",
                        description: "Keep table results focused on data columns only.",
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
      "Tune how the workspace is arranged, including the editor and results split.",
    keywords: ["layout", "editor", "results", "split"],
    children: [
      {
        kind: "category",
        id: "layout.tool-windows",
        title: "Tool windows",
        description: "Choose which built-in tool windows open on startup and which side they prefer.",
        keywords: ["tool windows", "project files", "database schemas", "startup"],
        children: [
          {
            kind: "page",
            id: "layout.tool-windows.defaults",
            title: "Built-in tool windows",
            description:
              "Set the startup visibility and default side for the Project files and Database schemas tool windows.",
            keywords: ["startup visibility", "left dock", "right dock", "project files", "database schemas"],
            sections: [
              {
                id: "layout.tool-windows.defaults.project-files",
                title: "Project files",
                description: "Choose how the Project files tool window should appear in a fresh workspace layout.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.project-files.visibility",
                    label: "Open Project files on startup",
                    path: "layout.toolWindowDefaults.projectFiles.openOnStartup",
                    options: [
                      {
                        value: true,
                        title: "Open on startup",
                        description: "Include Project files in the initial workspace layout.",
                      },
                      {
                        value: false,
                        title: "Keep closed on startup",
                        description: "Leave Project files hidden until you open it manually.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.project-files.side",
                    label: "Default side",
                    path: "layout.toolWindowDefaults.projectFiles.defaultSide",
                    options: [
                      {
                        value: "left",
                        title: "Left side",
                        description: "Dock Project files on the left in fresh layouts.",
                      },
                      {
                        value: "right",
                        title: "Right side",
                        description: "Dock Project files on the right in fresh layouts.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "layout.tool-windows.defaults.database-schemas",
                title: "Database schemas",
                description: "Choose how the Database schemas tool window should appear in a fresh workspace layout.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.database-schemas.visibility",
                    label: "Open Database schemas on startup",
                    path: "layout.toolWindowDefaults.databaseSchemas.openOnStartup",
                    options: [
                      {
                        value: true,
                        title: "Open on startup",
                        description: "Include Database schemas in the initial workspace layout.",
                      },
                      {
                        value: false,
                        title: "Keep closed on startup",
                        description: "Leave Database schemas hidden until you open it manually.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.database-schemas.side",
                    label: "Default side",
                    path: "layout.toolWindowDefaults.databaseSchemas.defaultSide",
                    options: [
                      {
                        value: "left",
                        title: "Left side",
                        description: "Dock Database schemas on the left in fresh layouts.",
                      },
                      {
                        value: "right",
                        title: "Right side",
                        description: "Dock Database schemas on the right in fresh layouts.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "layout.tool-windows.defaults.search-results",
                title: "Find + Replace",
                description: "Choose how the Find + Replace tool window should appear in a fresh workspace layout.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.search-results.visibility",
                    label: "Open Find + Replace on startup",
                    path: "layout.toolWindowDefaults.searchResults.openOnStartup",
                    options: [
                      {
                        value: true,
                        title: "Open on startup",
                        description: "Include Find + Replace in the initial workspace layout.",
                      },
                      {
                        value: false,
                        title: "Keep closed on startup",
                        description: "Leave Find + Replace hidden until you open it manually.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.search-results.side",
                    label: "Default side",
                    path: "layout.toolWindowDefaults.searchResults.defaultSide",
                    options: [
                      {
                        value: "left",
                        title: "Left side",
                        description: "Dock Find + Replace on the left in fresh layouts.",
                      },
                      {
                        value: "right",
                        title: "Right side",
                        description: "Dock Find + Replace on the right in fresh layouts.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "layout.tool-windows.defaults.query-history",
                title: "Query History",
                description: "Choose how the Query History tool window should appear in a fresh workspace layout.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.query-history.visibility",
                    label: "Open Query History on startup",
                    path: "layout.toolWindowDefaults.queryHistory.openOnStartup",
                    options: [
                      {
                        value: true,
                        title: "Open on startup",
                        description: "Include Query History in the initial workspace layout.",
                      },
                      {
                        value: false,
                        title: "Keep closed on startup",
                        description: "Leave Query History hidden until you open it manually.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.query-history.side",
                    label: "Default side",
                    path: "layout.toolWindowDefaults.queryHistory.defaultSide",
                    options: [
                      {
                        value: "right",
                        title: "Right side",
                        description: "Dock Query History on the right in fresh layouts.",
                      },
                      {
                        value: "left",
                        title: "Left side",
                        description: "Dock Query History on the left in fresh layouts.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "layout.tool-windows.defaults.snippets",
                title: "Snippets",
                description: "Choose how the Snippets tool window should appear in a fresh workspace layout.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.snippets.visibility",
                    label: "Open Snippets on startup",
                    path: "layout.toolWindowDefaults.snippets.openOnStartup",
                    options: [
                      {
                        value: true,
                        title: "Open on startup",
                        description: "Include Snippets in the initial workspace layout.",
                      },
                      {
                        value: false,
                        title: "Keep closed on startup",
                        description: "Leave Snippets hidden until you open it manually.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.snippets.side",
                    label: "Default side",
                    path: "layout.toolWindowDefaults.snippets.defaultSide",
                    options: [
                      {
                        value: "right",
                        title: "Right side",
                        description: "Dock Snippets on the right in fresh layouts.",
                      },
                      {
                        value: "left",
                        title: "Left side",
                        description: "Dock Snippets on the left in fresh layouts.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "layout.tool-windows.defaults.diagnostics-logs",
                title: "Diagnostics Logs",
                description: "Choose how the Diagnostics Logs tool window should appear in a fresh workspace layout.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.diagnostics-logs.visibility",
                    label: "Open Diagnostics Logs on startup",
                    path: "layout.toolWindowDefaults.diagnosticsLogs.openOnStartup",
                    options: [
                      {
                        value: true,
                        title: "Open on startup",
                        description: "Include Diagnostics Logs in the initial workspace layout.",
                      },
                      {
                        value: false,
                        title: "Keep closed on startup",
                        description: "Leave Diagnostics Logs hidden until you open it manually.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.diagnostics-logs.side",
                    label: "Default side",
                    path: "layout.toolWindowDefaults.diagnosticsLogs.defaultSide",
                    options: [
                      {
                        value: "right",
                        title: "Right side",
                        description: "Dock Diagnostics Logs on the right in fresh layouts.",
                      },
                      {
                        value: "left",
                        title: "Left side",
                        description: "Dock Diagnostics Logs on the left in fresh layouts.",
                      },
                    ],
                  },
                ],
              },
              {
                id: "layout.tool-windows.defaults.stored-variables",
                title: "Stored Variables",
                description: "Choose how the Stored Variables tool window should appear in a fresh workspace layout.",
                fields: [
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.stored-variables.visibility",
                    label: "Open Stored Variables on startup",
                    path: "layout.toolWindowDefaults.storedVariables.openOnStartup",
                    options: [
                      {
                        value: true,
                        title: "Open on startup",
                        description: "Include Stored Variables in the initial workspace layout.",
                      },
                      {
                        value: false,
                        title: "Keep closed on startup",
                        description: "Leave Stored Variables hidden until you open it manually.",
                      },
                    ],
                  },
                  {
                    kind: "choice",
                    id: "layout.tool-windows.defaults.stored-variables.side",
                    label: "Default side",
                    path: "layout.toolWindowDefaults.storedVariables.defaultSide",
                    options: [
                      {
                        value: "right",
                        title: "Right side",
                        description: "Dock Stored Variables on the right in fresh layouts.",
                      },
                      {
                        value: "left",
                        title: "Left side",
                        description: "Dock Stored Variables on the left in fresh layouts.",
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
      "Choose how project files, folders, and Find + Replace behave.",
    keywords: ["project", "files", "hidden", "folders", "restore", "find", "replace"],
    children: [
      {
        kind: "category",
        id: "project.browser",
        title: "Browser",
        description: "Configure the project tree shown in the Project files tool window.",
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
              {
                id: "project.browser.files.find-replace",
                title: "Find + Replace",
                description: "Choose whether project Find + Replace refreshes automatically.",
                fields: [
                  {
                    kind: "choice",
                    id: "project.browser.files.find-replace.refresh",
                    label: "Refresh mode",
                    path: "project.findReplaceAutoRefresh",
                    options: [
                      {
                        value: true,
                        title: "Refresh automatically",
                        description: "Update Find + Replace results after editing the find or replacement text.",
                      },
                      {
                        value: false,
                        title: "Refresh manually",
                        description: "Wait for the Find button before refreshing results.",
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
    id: "query-history",
    title: "Query History",
    description:
      "Control automatic query execution history snapshots and local retention.",
    keywords: ["query history", "history", "privacy", "retention", "snapshot"],
    children: [
      {
        kind: "page",
        id: "query-history.retention",
        title: "History retention",
        description:
          "Choose whether DBadger records execution snapshots and how long entries are kept.",
        keywords: ["query history", "save history", "snapshots", "max entries", "max age"],
        sections: [
          {
            id: "query-history.retention.privacy",
            title: "Privacy",
            description:
              "History stores executed query text and sampled result data locally.",
            fields: [
              {
                kind: "choice",
                id: "query-history.retention.privacy.enabled",
                label: "Query History",
                path: "queryHistory.enabled",
                options: [
                  {
                    value: true,
                    title: "Record history",
                    description:
                      "Save query text and up to 100 rows or documents per result set for Query History.",
                  },
                  {
                    value: false,
                    title: "Do not record history",
                    description:
                      "Stop saving Query History entries and clear persisted entries during normalization.",
                  },
                ],
              },
            ],
          },
          {
            id: "query-history.retention.limits",
            title: "Retention limits",
            description:
              "Entries are pruned by both count and age whenever history is saved or loaded.",
            fields: [
              {
                kind: "number",
                id: "query-history.retention.limits.max-entries",
                label: "Maximum saved queries",
                path: "queryHistory.maxEntries",
                min: 10,
                max: 5000,
                step: 10,
              },
              {
                kind: "number",
                id: "query-history.retention.limits.max-age",
                label: "Maximum age in days",
                path: "queryHistory.maxAgeDays",
                min: 1,
                max: 365,
                step: 1,
              },
            ],
          },
        ],
      },
    ],
  },
  {
    kind: "category",
    id: "diagnostics",
    title: "Diagnostics",
    description:
      "Control diagnostic output used when investigating DBadger behavior.",
    keywords: ["diagnostics", "logging", "debug", "console", "troubleshooting"],
    children: [
      {
        kind: "page",
        id: "diagnostics.logging",
        title: "Logging",
        description:
          "Choose how much structured diagnostic output DBadger writes to the developer console.",
        keywords: ["debug console logs", "structured logs", "logging"],
        sections: [
          {
            id: "diagnostics.logging.console",
            title: "Console output",
            description:
              "Choose whether debug-level frontend logs are emitted alongside info, warning, and error logs.",
            fields: [
              {
                kind: "choice",
                id: "diagnostics.logging.console.debug",
                label: "Debug console logs",
                path: "diagnostics.debugConsoleLogging",
                options: [
                  {
                    value: false,
                    title: "Info and above",
                    description:
                      "Suppress debug logs and keep routine console output concise.",
                  },
                  {
                    value: true,
                    title: "Include debug logs",
                    description:
                      "Emit debug-level workflow metadata in the developer console.",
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
