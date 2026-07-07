import {
  APP_COLOR_SCHEME_OPTIONS,
  EDITOR_COLOR_SCHEME_OPTIONS,
} from "./appearance";
import {
  TOOL_WINDOW_REGISTRY,
} from "./toolWindows";
import type { AppSettingsPath, ToolWindowId } from "../types";

export interface SettingsChoiceOption {
  value: boolean | number | string;
  title: string;
  description: string;
}

export type SettingsChoiceControl = "segmented" | "select" | "radio";

export interface SettingsChoiceFieldDefinition {
  kind: "choice";
  id: string;
  label: string;
  description?: string;
  path: AppSettingsPath;
  options: SettingsChoiceOption[];
  control?: SettingsChoiceControl;
  width?: "compact" | "medium";
}

export interface SettingsSwitchFieldDefinition {
  kind: "switch";
  id: string;
  label: string;
  description?: string;
  path: AppSettingsPath;
}

export interface SettingsCheckboxFieldDefinition {
  kind: "checkbox";
  id: string;
  label: string;
  description?: string;
  path: AppSettingsPath;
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
  width?: "compact" | "medium";
}

export type SettingsActionId =
  | "queryHistory.clear"
  | "recentFiles.clear"
  | "recentProjects.clear"
  | "scratchpad.clear"
  | "schemaCache.clear"
  | "settings.export.preferences"
  | "settings.export.preferencesAndLibraries"
  | "settings.export.fullBackup"
  | "settings.import";

export interface SettingsActionFieldDefinition {
  kind: "action";
  id: string;
  label: string;
  description?: string;
  actionId: SettingsActionId;
  tone?: "normal" | "danger";
}

export interface SettingsToolWindowDefaultsFieldDefinition {
  kind: "toolWindowDefaults";
  id: string;
  label: string;
  description?: string;
  toolWindows: Array<{
    id: ToolWindowId;
    label: string;
  }>;
}

export type SettingsFieldDefinition =
  | SettingsActionFieldDefinition
  | SettingsCheckboxFieldDefinition
  | SettingsChoiceFieldDefinition
  | SettingsNumberFieldDefinition
  | SettingsSwitchFieldDefinition
  | SettingsToolWindowDefaultsFieldDefinition;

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

const outputFormatOptions = (
  values: Array<"table" | "json" | "graph">,
): SettingsChoiceOption[] =>
  values.map((value) => ({
    value,
    title: value === "table" ? "Table" : value === "json" ? "JSON" : "Graph",
    description:
      value === "table"
        ? "Open compatible results in a grid."
        : value === "json"
          ? "Open compatible results as structured JSON."
          : "Open compatible graph results in the graph viewer.",
  }));

const toolWindowRows = Object.values(TOOL_WINDOW_REGISTRY)
  .map((entry) => ({
    id: entry.id,
    label: entry.title,
  }));

export const SETTINGS_TREE: SettingsTreeNode[] = [
  {
    kind: "page",
    id: "workspace.behavior",
    title: "Workspace Behavior",
    description: "Configure tab navigation, startup restore, close prompts, and connection defaults.",
    keywords: ["workspace", "tabs", "session", "restore", "connection", "close"],
    sections: [
      {
        id: "workspace.behavior.tabs",
        title: "Tabs",
        fields: [
          {
            kind: "choice",
            id: "workspace.tabs.switching",
            label: "Keyboard tab switching",
            path: "workspace.tabSwitchingMode",
            control: "segmented",
            options: [
              {
                value: "cycle",
                title: "Cycle",
                description: "Move through tabs in visible order.",
              },
              {
                value: "lastViewed",
                title: "Last viewed",
                description: "Jump back to the most recently focused tab.",
              },
            ],
          },
          {
            kind: "choice",
            id: "workspace.tabs.new-connection",
            label: "New query tabs",
            path: "workspace.defaultNewTabConnectionMode",
            control: "segmented",
            options: [
              {
                value: "active",
                title: "Use active connection",
                description: "New tabs inherit the active connection when one is selected.",
              },
              {
                value: "none",
                title: "Start disconnected",
                description: "New tabs do not select a connection automatically.",
              },
            ],
          },
        ],
      },
      {
        id: "workspace.behavior.restore",
        title: "Startup",
        fields: [
          {
            kind: "switch",
            id: "workspace.restore.project",
            label: "Restore previous project",
            description: "Reopen the last active project when DBadger starts.",
            path: "workspace.restoreProjectOnLaunch",
          },
          {
            kind: "switch",
            id: "workspace.restore.scratchpad",
            label: "Restore scratchpad tabs",
            description: "Reopen saved scratchpad query tabs on startup.",
            path: "workspace.restoreScratchpadOnLaunch",
          },
          {
            kind: "switch",
            id: "workspace.connection.remember",
            label: "Remember active connection",
            description: "Restore the last active connection when it still exists.",
            path: "workspace.rememberActiveConnection",
          },
        ],
      },
      {
        id: "workspace.behavior.safety",
        title: "Close prompts",
        fields: [
          {
            kind: "switch",
            id: "workspace.close.dirty-tabs",
            label: "Confirm before closing dirty tabs",
            description: "Ask before closing file tabs with unsaved changes.",
            path: "workspace.confirmBeforeClosingDirtyTabs",
          },
          {
            kind: "switch",
            id: "workspace.close.window",
            label: "Confirm before closing the window",
            description: "Ask before the app window closes.",
            path: "workspace.confirmBeforeClosingWindow",
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "editor.display",
    title: "Editor Display",
    description: "Tune Monaco editor display, typography, and visual helpers.",
    keywords: ["editor", "monaco", "word wrap", "line numbers", "whitespace", "font", "minimap"],
    sections: [
      {
        id: "editor.display.viewport",
        title: "Viewport",
        fields: [
          {
            kind: "choice",
            id: "editor.display.word-wrap",
            label: "Word wrap",
            path: "editor.wordWrap",
            control: "segmented",
            options: [
              {
                value: "off",
                title: "Off",
                description: "Keep long query lines on one line.",
              },
              {
                value: "on",
                title: "On",
                description: "Wrap long query lines inside the editor.",
              },
            ],
          },
          {
            kind: "switch",
            id: "editor.display.line-numbers",
            label: "Line numbers",
            description: "Show the line-number gutter.",
            path: "editor.lineNumbers",
          },
          {
            kind: "choice",
            id: "editor.display.whitespace",
            label: "Whitespace markers",
            path: "editor.renderWhitespace",
            control: "select",
            width: "medium",
            options: [
              { value: "none", title: "Never", description: "Hide whitespace markers." },
              { value: "selection", title: "Selection", description: "Show whitespace markers in selections." },
              { value: "boundary", title: "Boundary", description: "Show boundary and trailing whitespace." },
              { value: "all", title: "All", description: "Show every space and tab marker." },
            ],
          },
          {
            kind: "switch",
            id: "editor.display.scroll-beyond-last-line",
            label: "Scroll past last line",
            description: "Allow extra empty space below the final query line.",
            path: "editor.scrollBeyondLastLine",
          },
          {
            kind: "switch",
            id: "editor.display.minimap",
            label: "Minimap",
            description: "Show the Monaco code overview strip.",
            path: "editor.minimap",
          },
          {
            kind: "switch",
            id: "editor.display.ligatures",
            label: "Font ligatures",
            description: "Use ligatures when the current editor font supports them.",
            path: "editor.fontLigatures",
          },
        ],
      },
      {
        id: "editor.display.metrics",
        title: "Text metrics",
        fields: [
          {
            kind: "number",
            id: "editor.display.font-size",
            label: "Font size",
            path: "editor.fontSize",
            min: 12,
            max: 24,
            step: 1,
            width: "compact",
          },
          {
            kind: "number",
            id: "editor.display.line-height",
            label: "Line height",
            path: "editor.lineHeight",
            min: 18,
            max: 36,
            step: 1,
            width: "compact",
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "editor.formatting",
    title: "Editor Formatting",
    description: "Choose indentation behavior for query text.",
    keywords: ["editor", "formatting", "indent", "tabs", "spaces"],
    sections: [
      {
        id: "editor.formatting.indentation",
        title: "Indentation",
        fields: [
          {
            kind: "number",
            id: "editor.formatting.tab-size",
            label: "Tab size",
            path: "editor.tabSize",
            min: 1,
            max: 8,
            step: 1,
            width: "compact",
          },
          {
            kind: "choice",
            id: "editor.formatting.insert-spaces",
            label: "Indent using",
            path: "editor.insertSpaces",
            control: "segmented",
            options: [
              { value: true, title: "Spaces", description: "Insert spaces when indenting." },
              { value: false, title: "Tabs", description: "Insert tab characters when indenting." },
            ],
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "results.display",
    title: "Results Display",
    description: "Control result table and output-format defaults.",
    keywords: ["results", "table", "row numbers", "column types", "json", "graph"],
    sections: [
      {
        id: "results.display.table",
        title: "Table",
        fields: [
          {
            kind: "switch",
            id: "results.display.column-types",
            label: "Show column types",
            description: "Display type and nullability metadata under SQL column names.",
            path: "results.showColumnTypes",
          },
          {
            kind: "switch",
            id: "results.display.row-numbers",
            label: "Show row numbers",
            description: "Display a leading row-number gutter in table results.",
            path: "results.showRowNumbers",
          },
        ],
      },
      {
        id: "results.display.defaults",
        title: "Default output formats",
        fields: [
          {
            kind: "choice",
            id: "results.output.postgresql",
            label: "PostgreSQL",
            path: "results.defaultOutputFormats.postgresql",
            control: "segmented",
            options: outputFormatOptions(["table", "json"]),
          },
          {
            kind: "choice",
            id: "results.output.sqlite",
            label: "SQLite",
            path: "results.defaultOutputFormats.sqlite",
            control: "segmented",
            options: outputFormatOptions(["table", "json"]),
          },
          {
            kind: "choice",
            id: "results.output.mysql",
            label: "MySQL / MariaDB",
            path: "results.defaultOutputFormats.mysql",
            control: "segmented",
            options: outputFormatOptions(["table", "json"]),
          },
          {
            kind: "choice",
            id: "results.output.azuresql",
            label: "Azure SQL",
            path: "results.defaultOutputFormats.azuresql",
            control: "segmented",
            options: outputFormatOptions(["table", "json"]),
          },
          {
            kind: "choice",
            id: "results.output.mongodb",
            label: "MongoDB",
            path: "results.defaultOutputFormats.mongodb",
            control: "segmented",
            options: outputFormatOptions(["table", "json"]),
          },
          {
            kind: "choice",
            id: "results.output.neo4j",
            label: "Neo4j",
            path: "results.defaultOutputFormats.neo4j",
            control: "segmented",
            options: outputFormatOptions(["table", "json", "graph"]),
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "results.execution",
    title: "Execution Defaults",
    description: "Set result limits and initial result-pane behavior.",
    keywords: ["results", "execution", "row limit", "logs", "format"],
    sections: [
      {
        id: "results.execution.defaults",
        title: "Defaults",
        fields: [
          {
            kind: "number",
            id: "results.execution.row-limit",
            label: "Row limit",
            description: "Maximum rows requested for each result set.",
            path: "results.rowLimit",
            min: 500,
            max: 10000,
            step: 1,
            width: "medium",
          },
          {
            kind: "choice",
            id: "results.execution.initial-pane",
            label: "Initial pane",
            path: "results.initialActivePane",
            control: "segmented",
            options: [
              {
                value: "firstResult",
                title: "First result",
                description: "Open the first result set after execution.",
              },
              {
                value: "logs",
                title: "Logs",
                description: "Open logs first when logs are present.",
              },
            ],
          },
          {
            kind: "switch",
            id: "results.execution.remember-format",
            label: "Remember output format choices",
            description: "Persist manual result view changes as database defaults.",
            path: "results.rememberLastOutputFormat",
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "layout.windows",
    title: "Layout",
    description: "Configure editor/results split and tool-window startup defaults.",
    keywords: ["layout", "tool windows", "dock", "left", "right", "split"],
    sections: [
      {
        id: "layout.editor-results",
        title: "Editor and results",
        fields: [
          {
            kind: "number",
            id: "layout.editor-results.ratio",
            label: "Editor share",
            description: "Ratio of workspace height used by the editor before results open.",
            path: "layout.editorResultsPaneRatio",
            min: 0.25,
            max: 0.78,
            step: 0.01,
            width: "compact",
          },
        ],
      },
      {
        id: "layout.tool-windows.defaults",
        title: "Tool windows",
        description: "Default startup state for tool windows. Live dock geometry is stored separately.",
        fields: [
          {
            kind: "toolWindowDefaults",
            id: "layout.tool-windows.defaults.table",
            label: "Tool-window defaults",
            toolWindows: toolWindowRows,
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "appearance.theme",
    title: "Appearance",
    description: "Choose the app and editor color schemes.",
    keywords: ["appearance", "theme", "color", "dark", "light"],
    sections: [
      {
        id: "appearance.theme.colors",
        title: "Color schemes",
        fields: [
          {
            kind: "choice",
            id: "appearance.theme.app",
            label: "App scheme",
            path: "appearance.appColorScheme",
            control: "select",
            width: "medium",
            options: APP_COLOR_SCHEME_OPTIONS.map((option) => ({
              value: option.value,
              title: option.title,
              description: option.description,
            })),
          },
          {
            kind: "choice",
            id: "appearance.theme.editor",
            label: "Editor scheme",
            path: "appearance.editorColorScheme",
            control: "select",
            width: "medium",
            options: EDITOR_COLOR_SCHEME_OPTIONS.map((option) => ({
              value: option.value,
              title: option.title,
              description: option.description,
            })),
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "project.browser",
    title: "Project Browser",
    description: "Control project-tree visibility and Find + Replace refresh behavior.",
    keywords: ["project", "files", "hidden", "query files", "find replace"],
    sections: [
      {
        id: "project.browser.files",
        title: "Files",
        fields: [
          {
            kind: "switch",
            id: "project.browser.hidden",
            label: "Show hidden files",
            description: "Show dotfiles and hidden folders in the project tree.",
            path: "project.showHiddenFiles",
          },
          {
            kind: "choice",
            id: "project.browser.filter",
            label: "File filter",
            path: "project.fileFilterMode",
            control: "segmented",
            options: [
              { value: "all", title: "All", description: "Show all project files." },
              { value: "queryFiles", title: "Query files", description: "Show query-like files only." },
            ],
          },
          {
            kind: "switch",
            id: "project.browser.restore-expanded",
            label: "Restore expanded folders",
            description: "Remember expanded project folders across launches.",
            path: "project.restoreExpandedFolders",
          },
          {
            kind: "switch",
            id: "project.browser.search-refresh",
            label: "Auto-refresh Find + Replace",
            description: "Refresh project search results as file state changes.",
            path: "project.findReplaceAutoRefresh",
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "local-data.privacy",
    title: "Local Data and Privacy",
    description: "Control query history recording and clear local state that DBadger stores on this device.",
    keywords: ["privacy", "history", "clear", "recent", "scratchpad", "cache", "local data"],
    sections: [
      {
        id: "local-data.history.recording",
        title: "Query History recording",
        fields: [
          {
            kind: "switch",
            id: "query-history.enabled",
            label: "Record Query History",
            description: "Keep local entries for executed queries.",
            path: "queryHistory.enabled",
          },
          {
            kind: "switch",
            id: "query-history.record-query-text",
            label: "Record query text",
            description: "Store raw query text in local Query History entries.",
            path: "queryHistory.recordQueryText",
          },
          {
            kind: "switch",
            id: "query-history.record-snapshots",
            label: "Record result snapshots",
            description: "Store sampled result data with successful history entries.",
            path: "queryHistory.recordResultSnapshots",
          },
          {
            kind: "number",
            id: "query-history.snapshot-row-limit",
            label: "Snapshot rows",
            description: "Maximum rows or documents stored per result set snapshot.",
            path: "queryHistory.snapshotRowLimit",
            min: 0,
            max: 1000,
            step: 1,
            width: "compact",
          },
          {
            kind: "switch",
            id: "query-history.record-failures",
            label: "Record failed queries",
            description: "Store failed executions with redacted error previews.",
            path: "queryHistory.recordFailedQueries",
          },
        ],
      },
      {
        id: "local-data.history.retention",
        title: "Query History retention",
        fields: [
          {
            kind: "number",
            id: "query-history.max-entries",
            label: "Maximum entries",
            path: "queryHistory.maxEntries",
            min: 10,
            max: 5000,
            step: 1,
            width: "medium",
          },
          {
            kind: "number",
            id: "query-history.max-age",
            label: "Maximum age",
            description: "Maximum age in days before Query History entries are pruned.",
            path: "queryHistory.maxAgeDays",
            min: 1,
            max: 365,
            step: 1,
            width: "compact",
          },
        ],
      },
      {
        id: "local-data.actions",
        title: "Clear local data",
        fields: [
          {
            kind: "action",
            id: "local-data.clear-history",
            label: "Clear Query History",
            description: "Delete local history entries and stored result snapshots.",
            actionId: "queryHistory.clear",
            tone: "danger",
          },
          {
            kind: "action",
            id: "local-data.clear-recent-files",
            label: "Clear recent files",
            description: "Delete the recent file list.",
            actionId: "recentFiles.clear",
          },
          {
            kind: "action",
            id: "local-data.clear-recent-projects",
            label: "Clear recent projects",
            description: "Delete the recent project list.",
            actionId: "recentProjects.clear",
          },
          {
            kind: "action",
            id: "local-data.clear-scratchpad",
            label: "Clear saved scratchpad session",
            description: "Delete the scratchpad session restored at startup.",
            actionId: "scratchpad.clear",
            tone: "danger",
          },
          {
            kind: "action",
            id: "local-data.clear-schema-cache",
            label: "Clear schema and completion caches",
            description: "Clear cached schema/completion state for all connections.",
            actionId: "schemaCache.clear",
          },
        ],
      },
      {
        id: "local-data.backup",
        title: "Import and export",
        fields: [
          {
            kind: "action",
            id: "local-data.export-preferences",
            label: "Export preferences",
            description: "Export preference settings only.",
            actionId: "settings.export.preferences",
          },
          {
            kind: "action",
            id: "local-data.export-libraries",
            label: "Export preferences and libraries",
            description: "Export preferences plus app snippets and non-secret variables.",
            actionId: "settings.export.preferencesAndLibraries",
          },
          {
            kind: "action",
            id: "local-data.export-full",
            label: "Export full local backup",
            description: "Export preferences, session, layout, history, snippets, and non-secret variables.",
            actionId: "settings.export.fullBackup",
          },
          {
            kind: "action",
            id: "local-data.import",
            label: "Import settings or backup",
            description: "Import a DBadger preferences export or full local backup.",
            actionId: "settings.import",
          },
        ],
      },
    ],
  },
  {
    kind: "page",
    id: "advanced",
    title: "Advanced",
    description: "Less common notification and diagnostic preferences.",
    keywords: ["advanced", "notifications", "toast", "diagnostics", "debug", "console"],
    sections: [
      {
        id: "advanced.notifications",
        title: "Notifications",
        fields: [
          {
            kind: "number",
            id: "advanced.notifications.max-visible",
            label: "Maximum visible toasts",
            path: "notifications.maxVisibleToasts",
            min: 1,
            max: 10,
            step: 1,
            width: "compact",
          },
          {
            kind: "number",
            id: "advanced.notifications.success-duration",
            label: "Success toast duration",
            description: "Duration in milliseconds.",
            path: "notifications.successToastDurationMs",
            min: 1000,
            max: 20000,
            step: 100,
            width: "medium",
          },
          {
            kind: "number",
            id: "advanced.notifications.error-duration",
            label: "Error toast duration",
            description: "Duration in milliseconds.",
            path: "notifications.errorToastDurationMs",
            min: 1000,
            max: 30000,
            step: 100,
            width: "medium",
          },
        ],
      },
      {
        id: "advanced.diagnostics",
        title: "Diagnostics",
        fields: [
          {
            kind: "switch",
            id: "advanced.diagnostics.debug-console",
            label: "Debug console logs",
            description: "Emit debug-level structured frontend logs in the developer console.",
            path: "diagnostics.debugConsoleLogging",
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
            ...section.fields.flatMap(fieldSearchText),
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

function fieldSearchText(field: SettingsFieldDefinition): string[] {
  if (field.kind === "choice") {
    return [
      field.label,
      field.description ?? "",
      ...field.options.flatMap((option) => [
        option.title,
        option.description,
      ]),
    ];
  }

  if (field.kind === "number") {
    return [
      field.label,
      field.description ?? "",
      `${field.min}`,
      `${field.max}`,
      `${field.step}`,
    ];
  }

  if (field.kind === "action") {
    return [field.label, field.description ?? "", field.actionId];
  }

  if (field.kind === "toolWindowDefaults") {
    return [
      field.label,
      field.description ?? "",
      ...field.toolWindows.map((entry) => entry.label),
    ];
  }

  return [field.label, field.description ?? ""];
}
