import type { ComponentType, ReactNode } from "react";

import {
  DatabaseSchemasToolWindow,
  type DatabaseSchemasToolWindowProps,
} from "../components/DatabaseSchemasToolWindow";
import {
  ProjectFilesToolWindow,
  type ProjectFilesToolWindowProps,
} from "../components/ProjectFilesToolWindow";
import {
  SearchResultsToolWindow,
  type SearchResultsToolWindowProps,
} from "../components/SearchResultsToolWindow";
import {
  QueryHistoryToolWindow,
  type QueryHistoryToolWindowProps,
} from "../components/QueryHistoryToolWindow";
import {
  SnippetsToolWindow,
  type SnippetsToolWindowProps,
} from "../components/SnippetsToolWindow";
import {
  DiagnosticsLogsToolWindow,
  type DiagnosticsLogsToolWindowProps,
} from "../components/DiagnosticsLogsToolWindow";
import {
  StoredVariablesToolWindow,
  type StoredVariablesToolWindowProps,
} from "../components/StoredVariablesToolWindow";
import type {
  ToolWindowDockState,
  ToolWindowDefaults,
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
} from "../types";

const LEGACY_NAVIGATOR_TOOL_WINDOW_ID = "navigator";
const TOOL_WINDOW_IDS = [
  "projectFiles",
  "databaseSchemas",
  "searchResults",
  "queryHistory",
  "snippets",
  "diagnosticsLogs",
  "storedVariables",
] as const;
const TOOL_WINDOW_ID_SET = new Set<ToolWindowId>(TOOL_WINDOW_IDS);

const TOOL_WINDOW_MIN_WIDTH = 220;
const TOOL_WINDOW_MAX_WIDTH = 640;
const LEGACY_NAVIGATOR_REFERENCE_WIDTH = 1600;

export interface ToolWindowRenderContext {
  projectFiles: ProjectFilesToolWindowProps;
  databaseSchemas: DatabaseSchemasToolWindowProps;
  searchResults: SearchResultsToolWindowProps;
  queryHistory: QueryHistoryToolWindowProps;
  snippets: SnippetsToolWindowProps;
  diagnosticsLogs: DiagnosticsLogsToolWindowProps;
  storedVariables: StoredVariablesToolWindowProps;
  onOpenConnectionManager: () => void;
}

export interface ToolWindowDefinition<Props = Record<string, unknown>> {
  id: ToolWindowId;
  title: string;
  minWidth: number;
  defaultWidth: number;
  component: ComponentType<Props>;
  getProps: (context: ToolWindowRenderContext) => Props;
  getActions?: (context: ToolWindowRenderContext) => ReactNode;
}

const PROJECT_FILES_TOOL_WINDOW: ToolWindowDefinition<ProjectFilesToolWindowProps> = {
  id: "projectFiles",
  title: "Project files",
  minWidth: TOOL_WINDOW_MIN_WIDTH,
  defaultWidth: 280,
  component: ProjectFilesToolWindow,
  getProps: (context) => context.projectFiles,
};

const DATABASE_SCHEMAS_TOOL_WINDOW: ToolWindowDefinition<DatabaseSchemasToolWindowProps> = {
  id: "databaseSchemas",
  title: "Database schemas",
  minWidth: TOOL_WINDOW_MIN_WIDTH,
  defaultWidth: 320,
  component: DatabaseSchemasToolWindow,
  getProps: (context) => context.databaseSchemas,
  getActions: (context) => (
    <button
      type="button"
      className="db-pill rounded-full px-2 py-0.5 text-[4.5px] transition"
      onClick={context.onOpenConnectionManager}
    >
      Manage
    </button>
  ),
};

const SEARCH_RESULTS_TOOL_WINDOW: ToolWindowDefinition<SearchResultsToolWindowProps> = {
  id: "searchResults",
  title: "Find + Replace",
  minWidth: TOOL_WINDOW_MIN_WIDTH,
  defaultWidth: 340,
  component: SearchResultsToolWindow,
  getProps: (context) => context.searchResults,
};

const QUERY_HISTORY_TOOL_WINDOW: ToolWindowDefinition<QueryHistoryToolWindowProps> = {
  id: "queryHistory",
  title: "Query History",
  minWidth: TOOL_WINDOW_MIN_WIDTH,
  defaultWidth: 360,
  component: QueryHistoryToolWindow,
  getProps: (context) => context.queryHistory,
};

const SNIPPETS_TOOL_WINDOW: ToolWindowDefinition<SnippetsToolWindowProps> = {
  id: "snippets",
  title: "Snippets",
  minWidth: TOOL_WINDOW_MIN_WIDTH,
  defaultWidth: 380,
  component: SnippetsToolWindow,
  getProps: (context) => context.snippets,
};

const DIAGNOSTICS_LOGS_TOOL_WINDOW: ToolWindowDefinition<DiagnosticsLogsToolWindowProps> = {
  id: "diagnosticsLogs",
  title: "Diagnostics Logs",
  minWidth: TOOL_WINDOW_MIN_WIDTH,
  defaultWidth: 420,
  component: DiagnosticsLogsToolWindow,
  getProps: (context) => context.diagnosticsLogs,
};

const STORED_VARIABLES_TOOL_WINDOW: ToolWindowDefinition<StoredVariablesToolWindowProps> = {
  id: "storedVariables",
  title: "Stored Variables",
  minWidth: TOOL_WINDOW_MIN_WIDTH,
  defaultWidth: 360,
  component: StoredVariablesToolWindow,
  getProps: (context) => context.storedVariables,
};

export const TOOL_WINDOW_REGISTRY = {
  projectFiles: PROJECT_FILES_TOOL_WINDOW,
  databaseSchemas: DATABASE_SCHEMAS_TOOL_WINDOW,
  searchResults: SEARCH_RESULTS_TOOL_WINDOW,
  queryHistory: QUERY_HISTORY_TOOL_WINDOW,
  snippets: SNIPPETS_TOOL_WINDOW,
  diagnosticsLogs: DIAGNOSTICS_LOGS_TOOL_WINDOW,
  storedVariables: STORED_VARIABLES_TOOL_WINDOW,
} as unknown as Record<ToolWindowId, ToolWindowDefinition<Record<string, unknown>>>;

export const DEFAULT_TOOL_WINDOW_DEFAULTS: ToolWindowDefaults = {
  projectFiles: {
    openOnStartup: true,
    defaultSide: "left",
  },
  databaseSchemas: {
    openOnStartup: true,
    defaultSide: "left",
  },
  searchResults: {
    openOnStartup: false,
    defaultSide: "left",
  },
  queryHistory: {
    openOnStartup: false,
    defaultSide: "right",
  },
  snippets: {
    openOnStartup: false,
    defaultSide: "right",
  },
  diagnosticsLogs: {
    openOnStartup: false,
    defaultSide: "right",
  },
  storedVariables: {
    openOnStartup: false,
    defaultSide: "right",
  },
};

export function createDefaultToolWindowLayout(
  defaults: ToolWindowDefaults = DEFAULT_TOOL_WINDOW_DEFAULTS,
): ToolWindowLayoutState {
  const leftOrder = TOOL_WINDOW_IDS.filter(
    (id) => defaults[id].defaultSide === "left",
  );
  const rightOrder = TOOL_WINDOW_IDS.filter(
    (id) => defaults[id].defaultSide === "right",
  );
  const openIds = TOOL_WINDOW_IDS.filter(
    (id) => defaults[id].openOnStartup,
  );

  return {
    leftDock: {
      activeId: leftOrder.find((id) => openIds.includes(id)),
      order: [...leftOrder],
      width: undefined,
    },
    rightDock: {
      activeId: rightOrder.find((id) => openIds.includes(id)),
      order: [...rightOrder],
      width: undefined,
    },
    openIds: [...openIds],
  };
}

export function migrateLegacyNavigatorPaneRatio(
  navigatorPaneRatio: unknown,
): ToolWindowLayoutState {
  const defaultWidth = PROJECT_FILES_TOOL_WINDOW.defaultWidth;
  const rawWidth =
    typeof navigatorPaneRatio === "number" && Number.isFinite(navigatorPaneRatio)
      ? Math.round(navigatorPaneRatio * LEGACY_NAVIGATOR_REFERENCE_WIDTH)
      : defaultWidth;

  return normalizeToolWindowLayoutState({
    leftDock: {
      activeId: "projectFiles",
      order: ["projectFiles", "databaseSchemas"],
      width: rawWidth,
    },
    rightDock: {
      order: [],
    },
    openIds: ["projectFiles", "databaseSchemas"],
  });
}

export function normalizeToolWindowLayoutState(
  value: unknown,
  defaults: ToolWindowDefaults = DEFAULT_TOOL_WINDOW_DEFAULTS,
): ToolWindowLayoutState {
  const input = migrateLegacyNavigatorToolWindow(value);
  const defaultLayout = createBareToolWindowLayout();
  const defaultOpenIds = createDefaultToolWindowLayout(defaults).openIds;

  const leftDock = normalizeToolWindowDockState(
    input.leftDock,
    defaultLayout.leftDock,
  );
  const rightDock = normalizeToolWindowDockState(
    input.rightDock,
    defaultLayout.rightDock,
  );

  const assignedIds = new Set<ToolWindowId>(leftDock.order);
  const rightOrder = rightDock.order.filter((id) => !assignedIds.has(id));
  for (const id of rightOrder) {
    assignedIds.add(id);
  }

  for (const id of TOOL_WINDOW_IDS) {
    if (assignedIds.has(id)) {
      continue;
    }

    const targetDock =
      defaults[id].defaultSide === "right" ? rightOrder : leftDock.order;
    targetDock.push(id);
    assignedIds.add(id);
  }

  const openIds = Array.isArray(input.openIds)
    ? normalizeToolWindowIdList(input.openIds)
    : [...defaultOpenIds];

  const normalizedLeftDock = finalizeToolWindowDockState(leftDock, openIds);
  const normalizedRightDock = finalizeToolWindowDockState(
    {
      ...rightDock,
      order: rightOrder,
    },
    openIds,
  );

  return {
    leftDock: normalizedLeftDock,
    rightDock: normalizedRightDock,
    openIds,
  };
}

export function toggleToolWindow(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
  defaults: ToolWindowDefaults = DEFAULT_TOOL_WINDOW_DEFAULTS,
): ToolWindowLayoutState {
  return layout.openIds.includes(id)
    ? closeToolWindow(layout, id, defaults)
    : openToolWindow(layout, id, defaults);
}

export function openToolWindow(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
  defaults: ToolWindowDefaults = DEFAULT_TOOL_WINDOW_DEFAULTS,
): ToolWindowLayoutState {
  const dockSide = getToolWindowSide(layout, id) ?? defaults[id].defaultSide;
  const next = cloneToolWindowLayout(layout);

  if (!next.openIds.includes(id)) {
    next.openIds.push(id);
  }

  ensureToolWindowDocked(next, id, dockSide);
  getDockState(next, dockSide).activeId = id;

  return normalizeToolWindowLayoutState(next, defaults);
}

export function closeToolWindow(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
  defaults: ToolWindowDefaults = DEFAULT_TOOL_WINDOW_DEFAULTS,
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  next.openIds = next.openIds.filter((entry) => entry !== id);

  for (const side of ["left", "right"] as const) {
    const dock = getDockState(next, side);
    if (dock.activeId === id) {
      dock.activeId = dock.order.find((entry) => next.openIds.includes(entry));
    }
  }

  return normalizeToolWindowLayoutState(next, defaults);
}

export function moveToolWindow(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
  side: ToolWindowSide,
  defaults: ToolWindowDefaults = DEFAULT_TOOL_WINDOW_DEFAULTS,
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  const currentSide = getToolWindowSide(next, id);

  if (currentSide && currentSide !== side) {
    const sourceDock = getDockState(next, currentSide);
    sourceDock.order = sourceDock.order.filter((entry) => entry !== id);
    if (sourceDock.activeId === id) {
      sourceDock.activeId = sourceDock.order.find((entry) =>
        next.openIds.includes(entry),
      );
    }
  }

  ensureToolWindowDocked(next, id, side);

  if (!next.openIds.includes(id)) {
    next.openIds.push(id);
  }

  const targetDock = getDockState(next, side);
  const sourceDockWidth =
    currentSide && currentSide !== side
      ? getDockState(layout, currentSide).width
      : undefined;

  if (sourceDockWidth !== undefined && targetDock.width === undefined) {
    targetDock.width = sourceDockWidth;
  }

  targetDock.activeId = id;

  return normalizeToolWindowLayoutState(next, defaults);
}

export function setActiveToolWindow(
  layout: ToolWindowLayoutState,
  side: ToolWindowSide,
  id: ToolWindowId,
): ToolWindowLayoutState {
  const dock = getDockState(layout, side);

  if (!dock.order.includes(id) || !layout.openIds.includes(id)) {
    return layout;
  }

  return {
    ...layout,
    [side === "left" ? "leftDock" : "rightDock"]: {
      ...dock,
      activeId: id,
    },
  };
}

export function commitToolWindowWidth(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
  side: ToolWindowSide,
  width: number,
): ToolWindowLayoutState {
  const dock = getDockState(layout, side);

  if (!dock.order.includes(id)) {
    return layout;
  }

  const normalizedWidth = normalizeToolWindowWidth(width);

  return {
    ...layout,
    [side === "left" ? "leftDock" : "rightDock"]: {
      ...dock,
      width: normalizedWidth,
    },
  };
}

export function getToolWindowSide(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
): ToolWindowSide | undefined {
  if (layout.leftDock.order.includes(id)) {
    return "left";
  }

  if (layout.rightDock.order.includes(id)) {
    return "right";
  }

  return undefined;
}

export function getOpenToolWindowIdsForSide(
  layout: ToolWindowLayoutState,
  side: ToolWindowSide,
): ToolWindowId[] {
  const dock = getDockState(layout, side);
  return dock.order.filter((id) => layout.openIds.includes(id));
}

export function getActiveToolWindowIdForSide(
  layout: ToolWindowLayoutState,
  side: ToolWindowSide,
): ToolWindowId | undefined {
  const dock = getDockState(layout, side);
  const visibleIds = getOpenToolWindowIdsForSide(layout, side);

  if (dock.activeId && visibleIds.includes(dock.activeId)) {
    return dock.activeId;
  }

  return visibleIds[0];
}

export function normalizeToolWindowWidth(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(
      Math.min(Math.max(value, TOOL_WINDOW_MIN_WIDTH), TOOL_WINDOW_MAX_WIDTH),
    );
  }

  return TOOL_WINDOW_MIN_WIDTH;
}

export function normalizeToolWindowDefaults(value: unknown): ToolWindowDefaults {
  const input = isRecord(value) ? value : {};

  return {
    projectFiles: normalizeToolWindowDefaultSettings(
      input.projectFiles,
      DEFAULT_TOOL_WINDOW_DEFAULTS.projectFiles,
    ),
    databaseSchemas: normalizeToolWindowDefaultSettings(
      input.databaseSchemas,
      DEFAULT_TOOL_WINDOW_DEFAULTS.databaseSchemas,
    ),
    searchResults: normalizeToolWindowDefaultSettings(
      input.searchResults,
      DEFAULT_TOOL_WINDOW_DEFAULTS.searchResults,
    ),
    queryHistory: normalizeToolWindowDefaultSettings(
      input.queryHistory,
      DEFAULT_TOOL_WINDOW_DEFAULTS.queryHistory,
    ),
    snippets: normalizeToolWindowDefaultSettings(
      input.snippets,
      DEFAULT_TOOL_WINDOW_DEFAULTS.snippets,
    ),
    diagnosticsLogs: normalizeToolWindowDefaultSettings(
      input.diagnosticsLogs,
      DEFAULT_TOOL_WINDOW_DEFAULTS.diagnosticsLogs,
    ),
    storedVariables: normalizeToolWindowDefaultSettings(
      input.storedVariables,
      DEFAULT_TOOL_WINDOW_DEFAULTS.storedVariables,
    ),
  };
}

function createBareToolWindowLayout(): ToolWindowLayoutState {
  return {
    leftDock: {
      activeId: undefined,
      order: [],
      width: undefined,
    },
    rightDock: {
      activeId: undefined,
      order: [],
      width: undefined,
    },
    openIds: [],
  };
}

function normalizeToolWindowDefaultSettings(
  value: unknown,
  fallback: ToolWindowDefaults[ToolWindowId],
) {
  const input = isRecord(value) ? value : {};

  return {
    openOnStartup:
      typeof input.openOnStartup === "boolean"
        ? input.openOnStartup
        : fallback.openOnStartup,
    defaultSide:
      input.defaultSide === "right" || input.defaultSide === "left"
        ? input.defaultSide
        : fallback.defaultSide,
  };
}

function normalizeToolWindowDockState(
  value: unknown,
  fallback: ToolWindowDockState,
): ToolWindowDockState {
  const input = isRecord(value) ? value : {};
  const order = Array.isArray(input.order)
    ? normalizeToolWindowIdList(input.order)
    : [...fallback.order];
  const width =
    typeof input.width === "number" && Number.isFinite(input.width)
      ? normalizeToolWindowWidth(input.width)
      : undefined;

  return {
    activeId: isToolWindowId(input.activeId) ? input.activeId : undefined,
    order,
    width,
  };
}

function finalizeToolWindowDockState(
  dock: ToolWindowDockState,
  openIds: ToolWindowId[],
): ToolWindowDockState {
  return {
    activeId:
      dock.activeId && dock.order.includes(dock.activeId) && openIds.includes(dock.activeId)
        ? dock.activeId
        : dock.order.find((id) => openIds.includes(id)),
    order: [...dock.order],
    width: dock.width,
  };
}

function normalizeToolWindowIdList(value: unknown[]): ToolWindowId[] {
  const seen = new Set<ToolWindowId>();
  const ids: ToolWindowId[] = [];

  for (const entry of value) {
    if (!isToolWindowId(entry) || seen.has(entry)) {
      continue;
    }

    ids.push(entry);
    seen.add(entry);
  }

  return ids;
}

function ensureToolWindowDocked(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
  side: ToolWindowSide,
) {
  const targetDock = getDockState(layout, side);

  if (!targetDock.order.includes(id)) {
    targetDock.order.push(id);
  }
}

function cloneToolWindowLayout(
  layout: ToolWindowLayoutState,
): ToolWindowLayoutState {
  return {
    leftDock: {
      activeId: layout.leftDock.activeId,
      order: [...layout.leftDock.order],
      width: layout.leftDock.width,
    },
    rightDock: {
      activeId: layout.rightDock.activeId,
      order: [...layout.rightDock.order],
      width: layout.rightDock.width,
    },
    openIds: [...layout.openIds],
  };
}

function getDockState(
  layout: ToolWindowLayoutState,
  side: ToolWindowSide,
): ToolWindowDockState {
  return side === "left" ? layout.leftDock : layout.rightDock;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function migrateLegacyNavigatorToolWindow(value: unknown): Record<string, unknown> {
  const input = isRecord(value) ? value : {};

  const leftDock = migrateLegacyNavigatorDockState(input.leftDock);
  const rightDock = migrateLegacyNavigatorDockState(input.rightDock);
  const openIds = Array.isArray(input.openIds)
    ? expandLegacyNavigatorIds(input.openIds)
    : input.openIds;

  return {
    ...input,
    leftDock,
    rightDock,
    openIds,
  };
}

function migrateLegacyNavigatorDockState(value: unknown): Record<string, unknown> | unknown {
  const input = isRecord(value) ? value : value;

  if (!isRecord(input)) {
    return value;
  }

  const order = Array.isArray(input.order)
    ? expandLegacyNavigatorIds(input.order)
    : input.order;
  const widths = isRecord(input.widths)
    ? expandLegacyNavigatorWidths(input.widths)
    : input.widths;
  const activeId =
    input.activeId === LEGACY_NAVIGATOR_TOOL_WINDOW_ID
      ? "projectFiles"
      : input.activeId;

  return {
    ...input,
    activeId,
    order,
    widths,
  };
}

function expandLegacyNavigatorIds(ids: unknown[]): unknown[] {
  const expanded: unknown[] = [];

  for (const id of ids) {
    if (id === LEGACY_NAVIGATOR_TOOL_WINDOW_ID) {
      expanded.push("projectFiles", "databaseSchemas");
      continue;
    }

    expanded.push(id);
  }

  return expanded;
}

function expandLegacyNavigatorWidths(
  widths: Record<string, unknown>,
): Record<string, unknown> {
  if (!(LEGACY_NAVIGATOR_TOOL_WINDOW_ID in widths)) {
    return widths;
  }

  const legacyWidth = widths[LEGACY_NAVIGATOR_TOOL_WINDOW_ID];
  const nextWidths = { ...widths };
  delete nextWidths[LEGACY_NAVIGATOR_TOOL_WINDOW_ID];

  if (!("projectFiles" in nextWidths)) {
    nextWidths.projectFiles = legacyWidth;
  }

  if (!("databaseSchemas" in nextWidths)) {
    nextWidths.databaseSchemas = legacyWidth;
  }

  return nextWidths;
}

function isToolWindowId(value: unknown): value is ToolWindowId {
  return typeof value === "string" && TOOL_WINDOW_ID_SET.has(value as ToolWindowId);
}
