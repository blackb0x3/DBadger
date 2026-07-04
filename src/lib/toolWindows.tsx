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
  ToolWindowFloatingModalState,
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
  ToolWindowTabDragSource,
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
const TOOL_WINDOW_MODAL_MIN_WIDTH = 260;
const TOOL_WINDOW_MODAL_MIN_HEIGHT = 180;
const TOOL_WINDOW_MODAL_DEFAULT_WIDTH = 360;
const TOOL_WINDOW_MODAL_DEFAULT_HEIGHT = 420;
const TOOL_WINDOW_MODAL_MAX_WIDTH = 960;
const TOOL_WINDOW_MODAL_MAX_HEIGHT = 900;
const LEGACY_NAVIGATOR_REFERENCE_WIDTH = 1600;

export interface ToolWindowFloatingModalGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ToolWindowTabPlacement = "before" | "after";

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
    floatingModals: [],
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
  const openIds = Array.isArray(input.openIds)
    ? normalizeToolWindowIdList(input.openIds)
    : [...defaultOpenIds];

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

  const floatingModals = normalizeFloatingModals(
    input.floatingModals,
    assignedIds,
    openIds,
  );

  for (const id of TOOL_WINDOW_IDS) {
    if (assignedIds.has(id)) {
      continue;
    }

    const targetDock =
      defaults[id].defaultSide === "right" ? rightOrder : leftDock.order;
    targetDock.push(id);
    assignedIds.add(id);
  }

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
    floatingModals: finalizeFloatingModals(floatingModals, openIds),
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
  const next = cloneToolWindowLayout(layout);

  if (!next.openIds.includes(id)) {
    next.openIds.push(id);
  }

  const floatingModal = next.floatingModals.find((modal) =>
    modal.order.includes(id),
  );
  if (floatingModal) {
    floatingModal.activeId = id;
    floatingModal.zIndex = nextFloatingZIndex(next);
    return normalizeToolWindowLayoutState(next, defaults);
  }

  const dockSide = getToolWindowSide(layout, id) ?? defaults[id].defaultSide;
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

  for (const modal of next.floatingModals) {
    modal.order = modal.order.filter((entry) => entry !== id);
    if (modal.activeId === id) {
      modal.activeId = modal.order.find((entry) => next.openIds.includes(entry));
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

  removeToolWindowFromFloatingModals(next, id);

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

export function setActiveFloatingToolWindow(
  layout: ToolWindowLayoutState,
  modalId: string,
  id: ToolWindowId,
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  const modal = next.floatingModals.find((entry) => entry.id === modalId);

  if (!modal || !modal.order.includes(id) || !next.openIds.includes(id)) {
    return layout;
  }

  modal.activeId = id;
  modal.zIndex = nextFloatingZIndex(next);

  return normalizeToolWindowLayoutState(next);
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

export function createFloatingToolWindowModal(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
  modalId: string,
  geometry: Partial<ToolWindowFloatingModalGeometry> = {},
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  removeToolWindowFromDocks(next, id);
  removeToolWindowFromFloatingModals(next, id);

  if (!next.openIds.includes(id)) {
    next.openIds.push(id);
  }

  next.floatingModals.push({
    id: normalizeModalId(modalId),
    activeId: id,
    order: [id],
    x: normalizeModalCoordinate(geometry.x, 80),
    y: normalizeModalCoordinate(geometry.y, 72),
    width: normalizeModalWidth(geometry.width),
    height: normalizeModalHeight(geometry.height),
    zIndex: nextFloatingZIndex(next),
  });

  return normalizeToolWindowLayoutState(next);
}

export function moveToolWindowToFloatingModal(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
  modalId: string,
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  const modal = next.floatingModals.find((entry) => entry.id === modalId);

  if (!modal) {
    return layout;
  }

  removeToolWindowFromDocks(next, id);
  removeToolWindowFromFloatingModals(next, id);

  if (!next.openIds.includes(id)) {
    next.openIds.push(id);
  }

  modal.order.push(id);
  modal.activeId = id;
  modal.zIndex = nextFloatingZIndex(next);

  return normalizeToolWindowLayoutState(next);
}

export function reorderToolWindowTab(
  layout: ToolWindowLayoutState,
  source: ToolWindowTabDragSource,
  id: ToolWindowId,
  targetId: ToolWindowId,
  placement: ToolWindowTabPlacement,
): ToolWindowLayoutState {
  if (id === targetId) {
    return layout;
  }

  const next = cloneToolWindowLayout(layout);
  const container = getToolWindowOrderContainer(next, source);

  if (!container || !container.order.includes(id) || !container.order.includes(targetId)) {
    return layout;
  }

  const reordered = reorderToolWindowIds(container.order, id, targetId, placement);
  if (reordered === container.order) {
    return layout;
  }

  container.order = reordered;
  container.activeId = id;

  if (source.kind === "floating") {
    const modal = next.floatingModals.find((entry) => entry.id === source.modalId);
    if (modal) {
      modal.zIndex = nextFloatingZIndex(next);
    }
  }

  return normalizeToolWindowLayoutState(next);
}

export function moveFloatingToolWindowModal(
  layout: ToolWindowLayoutState,
  modalId: string,
  x: number,
  y: number,
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  const modal = next.floatingModals.find((entry) => entry.id === modalId);

  if (!modal) {
    return layout;
  }

  modal.x = normalizeModalCoordinate(x, modal.x);
  modal.y = normalizeModalCoordinate(y, modal.y);
  modal.zIndex = nextFloatingZIndex(next);

  return normalizeToolWindowLayoutState(next);
}

export function resizeFloatingToolWindowModal(
  layout: ToolWindowLayoutState,
  modalId: string,
  geometry: ToolWindowFloatingModalGeometry,
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  const modal = next.floatingModals.find((entry) => entry.id === modalId);

  if (!modal) {
    return layout;
  }

  modal.x = normalizeModalCoordinate(geometry.x, modal.x);
  modal.y = normalizeModalCoordinate(geometry.y, modal.y);
  modal.width = normalizeModalWidth(geometry.width);
  modal.height = normalizeModalHeight(geometry.height);
  modal.zIndex = nextFloatingZIndex(next);

  return normalizeToolWindowLayoutState(next);
}

export function raiseFloatingToolWindowModal(
  layout: ToolWindowLayoutState,
  modalId: string,
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  const modal = next.floatingModals.find((entry) => entry.id === modalId);

  if (!modal) {
    return layout;
  }

  modal.zIndex = nextFloatingZIndex(next);
  return normalizeToolWindowLayoutState(next);
}

export function dockFloatingToolWindowModal(
  layout: ToolWindowLayoutState,
  modalId: string,
  side: ToolWindowSide,
): ToolWindowLayoutState {
  const next = cloneToolWindowLayout(layout);
  const modal = next.floatingModals.find((entry) => entry.id === modalId);

  if (!modal) {
    return layout;
  }

  const visibleModalIds = modal.order.filter((id) => next.openIds.includes(id));
  next.floatingModals = next.floatingModals.filter((entry) => entry.id !== modalId);

  const dock = getDockState(next, side);
  for (const id of visibleModalIds) {
    removeToolWindowFromDocks(next, id);
    if (!dock.order.includes(id)) {
      dock.order.push(id);
    }
  }

  const activeId =
    modal.activeId && visibleModalIds.includes(modal.activeId)
      ? modal.activeId
      : visibleModalIds[0];
  if (activeId) {
    dock.activeId = activeId;
  }

  return normalizeToolWindowLayoutState(next);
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

export function isToolWindowFloating(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
) {
  return layout.floatingModals.some((modal) => modal.order.includes(id));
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
    floatingModals: [],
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

function normalizeFloatingModals(
  value: unknown,
  assignedIds: Set<ToolWindowId>,
  openIds: ToolWindowId[],
): ToolWindowFloatingModalState[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const modalIds = new Set<string>();
  const modals: ToolWindowFloatingModalState[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }

    const id = normalizeOptionalNonEmptyString(entry.id);
    if (!id || modalIds.has(id)) {
      continue;
    }

    const order = Array.isArray(entry.order)
      ? normalizeToolWindowIdList(entry.order).filter((toolWindowId) => {
          if (!openIds.includes(toolWindowId)) {
            return false;
          }

          if (assignedIds.has(toolWindowId)) {
            return false;
          }

          assignedIds.add(toolWindowId);
          return true;
        })
      : [];

    if (order.length === 0) {
      continue;
    }

    modalIds.add(id);
    modals.push({
      id,
      activeId:
        isToolWindowId(entry.activeId) && order.includes(entry.activeId)
          ? entry.activeId
          : order[0],
      order,
      x: normalizeModalCoordinate(entry.x, 80),
      y: normalizeModalCoordinate(entry.y, 72),
      width: normalizeModalWidth(entry.width),
      height: normalizeModalHeight(entry.height),
      zIndex: normalizeModalZIndex(entry.zIndex),
    });
  }

  return modals;
}

function finalizeFloatingModals(
  modals: ToolWindowFloatingModalState[],
  openIds: ToolWindowId[],
): ToolWindowFloatingModalState[] {
  return modals.flatMap((modal) => {
    const order = modal.order.filter((id) => openIds.includes(id));

    if (order.length === 0) {
      return [];
    }

    return [{
      ...modal,
      activeId:
        modal.activeId && order.includes(modal.activeId)
          ? modal.activeId
          : order[0],
      order,
    }];
  });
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
    floatingModals: (layout.floatingModals ?? []).map((modal) => ({
      ...modal,
      order: [...modal.order],
    })),
    openIds: [...layout.openIds],
  };
}

function getDockState(
  layout: ToolWindowLayoutState,
  side: ToolWindowSide,
): ToolWindowDockState {
  return side === "left" ? layout.leftDock : layout.rightDock;
}

function getToolWindowOrderContainer(
  layout: ToolWindowLayoutState,
  source: ToolWindowTabDragSource,
): ToolWindowDockState | ToolWindowFloatingModalState | undefined {
  if (source.kind === "dock") {
    return getDockState(layout, source.side);
  }

  return layout.floatingModals.find((entry) => entry.id === source.modalId);
}

function reorderToolWindowIds(
  order: ToolWindowId[],
  id: ToolWindowId,
  targetId: ToolWindowId,
  placement: ToolWindowTabPlacement,
) {
  const currentIndex = order.indexOf(id);
  const targetIndex = order.indexOf(targetId);

  if (currentIndex === -1 || targetIndex === -1) {
    return order;
  }

  const next = order.filter((entry) => entry !== id);
  const targetIndexAfterRemoval = next.indexOf(targetId);
  const insertIndex =
    placement === "before" ? targetIndexAfterRemoval : targetIndexAfterRemoval + 1;

  next.splice(insertIndex, 0, id);
  return arraysEqual(next, order) ? order : next;
}

function arraysEqual<T>(left: T[], right: T[]) {
  return left.length === right.length && left.every((entry, index) => entry === right[index]);
}

function removeToolWindowFromDocks(layout: ToolWindowLayoutState, id: ToolWindowId) {
  for (const side of ["left", "right"] as const) {
    const dock = getDockState(layout, side);
    dock.order = dock.order.filter((entry) => entry !== id);
    if (dock.activeId === id) {
      dock.activeId = dock.order.find((entry) => layout.openIds.includes(entry));
    }
  }
}

function removeToolWindowFromFloatingModals(
  layout: ToolWindowLayoutState,
  id: ToolWindowId,
) {
  for (const modal of layout.floatingModals) {
    modal.order = modal.order.filter((entry) => entry !== id);
    if (modal.activeId === id) {
      modal.activeId = modal.order.find((entry) => layout.openIds.includes(entry));
    }
  }
}

function nextFloatingZIndex(layout: ToolWindowLayoutState) {
  return Math.max(0, ...layout.floatingModals.map((modal) => modal.zIndex)) + 1;
}

function normalizeModalId(value: string) {
  return value.trim().length > 0 ? value.trim() : `floating-${Date.now()}`;
}

function normalizeOptionalNonEmptyString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function normalizeModalCoordinate(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : fallback;
}

function normalizeModalWidth(value: unknown) {
  return normalizeIntegerInRange(
    value,
    TOOL_WINDOW_MODAL_MIN_WIDTH,
    TOOL_WINDOW_MODAL_MAX_WIDTH,
    TOOL_WINDOW_MODAL_DEFAULT_WIDTH,
  );
}

function normalizeModalHeight(value: unknown) {
  return normalizeIntegerInRange(
    value,
    TOOL_WINDOW_MODAL_MIN_HEIGHT,
    TOOL_WINDOW_MODAL_MAX_HEIGHT,
    TOOL_WINDOW_MODAL_DEFAULT_HEIGHT,
  );
}

function normalizeModalZIndex(value: unknown) {
  return normalizeIntegerInRange(value, 1, 10000, 1);
}

function normalizeIntegerInRange(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(Math.max(Math.round(value), min), max);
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
