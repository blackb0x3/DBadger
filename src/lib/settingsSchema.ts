import type { AppSettingsPath } from "../types";

export interface SettingsChoiceOption {
  value: boolean | number | string;
  title: string;
  description: string;
}

export interface SettingsFieldDefinition {
  kind: "choice";
  id: string;
  label: string;
  description?: string;
  path: AppSettingsPath;
  options: SettingsChoiceOption[];
}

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
                    kind: "choice",
                    id: "results.execution.row-limit.value.option",
                    label: "Row limit",
                    path: "results.rowLimit",
                    options: [
                      {
                        value: 500,
                        title: "500 rows",
                        description: "Lightweight preview for very large tables.",
                      },
                      {
                        value: 1000,
                        title: "1,000 rows",
                        description: "Default balance of data and performance.",
                      },
                      {
                        value: 5000,
                        title: "5,000 rows",
                        description: "Larger result sets for analysis queries.",
                      },
                      {
                        value: 10000,
                        title: "10,000 rows",
                        description: "Maximum row count before virtualisation becomes important.",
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
              ...field.options.flatMap((option) => [
                option.title,
                option.description,
              ]),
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
