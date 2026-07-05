import {
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
  useRef,
  useState,
} from "react";
import { LuRefreshCw, LuSettings } from "react-icons/lu";

import { ErrorBoundary } from "./ErrorBoundary";
import { QueryTabs } from "./QueryTabs";
import { ResultsPanel } from "./ResultsPanel";
import { SplitPane } from "./SplitPane";
import { ToolWindowFloatingLayer } from "./ToolWindowFloatingLayer";
import { ToolWindowHost } from "./ToolWindowHost";
import { databaseLabel } from "../lib/query";
import type {
  ToolWindowFloatingModalGeometry,
  ToolWindowRenderContext,
  ToolWindowTabPlacement,
} from "../lib/toolWindows";
import { TOOL_WINDOW_REGISTRY } from "../lib/toolWindows";
import type {
  AppSettings,
  ConnectionConfig,
  QueryTab,
  ToolWindowId,
  ToolWindowSide,
  ToolWindowTabDragSource,
} from "../types";

interface AppMainLayoutProps {
  appMenu: ReactNode;
  isAppMenuOpen: boolean;
  activeQueryTab?: QueryTab;
  activeQueryTabConnection?: ConnectionConfig;
  dirtyFileCount: number;
  loadingConnections: boolean;
  settings: AppSettings;
  toolWindowContext: ToolWindowRenderContext;
  queryTabsProps: ComponentProps<typeof QueryTabs>;
  resultsPanelProps: ComponentProps<typeof ResultsPanel>;
  onOpenSettings: () => void;
  onReloadApp: () => void;
  onCloseToolWindow: (id: ToolWindowId) => void;
  onSelectToolWindow: (side: ToolWindowSide, id: ToolWindowId) => void;
  onSelectFloatingToolWindow: (modalId: string, id: ToolWindowId) => void;
  onToolWindowWidthCommit: (id: ToolWindowId, side: ToolWindowSide, width: number) => void;
  onMoveToolWindow: (id: ToolWindowId, side: ToolWindowSide) => void;
  onCreateFloatingToolWindow: (
    id: ToolWindowId,
    geometry: Partial<ToolWindowFloatingModalGeometry>,
  ) => void;
  onMoveToolWindowToFloatingModal: (id: ToolWindowId, modalId: string) => void;
  onReorderToolWindowTab: (
    source: ToolWindowTabDragSource,
    id: ToolWindowId,
    targetId: ToolWindowId,
    placement: ToolWindowTabPlacement,
  ) => void;
  onMoveFloatingToolWindowModal: (modalId: string, x: number, y: number) => void;
  onResizeFloatingToolWindowModal: (
    modalId: string,
    geometry: ToolWindowFloatingModalGeometry,
  ) => void;
  onRaiseFloatingToolWindowModal: (modalId: string) => void;
  onDockFloatingToolWindowModal: (modalId: string, side: ToolWindowSide) => void;
  onEditorResultsRatioCommit: (ratio: number) => void;
}

const TOOL_WINDOW_TAB_DRAG_THRESHOLD = 8;
const TOOL_WINDOW_TAB_DOCK_ZONE_WIDTH = 48;
const FLOATING_TOOL_WINDOW_WIDTH = 360;
const FLOATING_TOOL_WINDOW_HEIGHT = 420;

interface RelativeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

type ToolWindowTabDragTarget =
  | {
      kind: "reorder";
      targetId: ToolWindowId;
      placement: ToolWindowTabPlacement;
      markerRect: RelativeRect;
    }
  | {
      kind: "dock";
      side: ToolWindowSide;
    }
  | {
      kind: "floating";
      modalId: string;
      rect: RelativeRect;
    }
  | {
      kind: "source";
    }
  | {
      kind: "workspace";
    };

interface ToolWindowTabDragState {
  id: ToolWindowId;
  label: string;
  cursorX: number;
  cursorY: number;
  sourceRect?: RelativeRect;
  target: ToolWindowTabDragTarget;
}

export function AppMainLayout({
  appMenu,
  isAppMenuOpen,
  activeQueryTab,
  activeQueryTabConnection,
  dirtyFileCount,
  loadingConnections,
  settings,
  toolWindowContext,
  queryTabsProps,
  resultsPanelProps,
  onOpenSettings,
  onReloadApp,
  onCloseToolWindow,
  onSelectToolWindow,
  onSelectFloatingToolWindow,
  onToolWindowWidthCommit,
  onMoveToolWindow,
  onCreateFloatingToolWindow,
  onMoveToolWindowToFloatingModal,
  onReorderToolWindowTab,
  onMoveFloatingToolWindowModal,
  onResizeFloatingToolWindowModal,
  onRaiseFloatingToolWindowModal,
  onDockFloatingToolWindowModal,
  onEditorResultsRatioCommit,
}: AppMainLayoutProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [tabDragState, setTabDragState] = useState<ToolWindowTabDragState | null>(
    null,
  );

  function handleToolWindowTabPointerDown(
    source: ToolWindowTabDragSource,
    id: ToolWindowId,
    event: PointerEvent<HTMLButtonElement>,
  ) {
    if (event.button !== 0) {
      return;
    }

    const sourceGroupRect = event.currentTarget
      .closest("[data-tool-window-group]")
      ?.getBoundingClientRect();
    const sourceGroupElement = event.currentTarget.closest(
      "[data-tool-window-group]",
    );
    const startX = event.clientX;
    const startY = event.clientY;
    const label = TOOL_WINDOW_REGISTRY[id].title;
    let moved = false;

    const makeDragState = (
      moveEvent: globalThis.PointerEvent,
    ): ToolWindowTabDragState => {
      const rootRect = rootRef.current?.getBoundingClientRect();
      const sourceRect =
        sourceGroupRect && rootRect
          ? toRelativeRect(sourceGroupRect, rootRect)
          : undefined;

      return {
        id,
        label,
        cursorX: rootRect ? moveEvent.clientX - rootRect.left : moveEvent.clientX,
        cursorY: rootRect ? moveEvent.clientY - rootRect.top : moveEvent.clientY,
        sourceRect,
        target: getToolWindowTabDragTarget(
          moveEvent,
          source,
          id,
          sourceGroupElement,
          sourceGroupRect,
          rootRect,
        ),
      };
    };

    const handlePointerMove = (moveEvent: globalThis.PointerEvent) => {
      const distance = Math.hypot(
        moveEvent.clientX - startX,
        moveEvent.clientY - startY,
      );

      if (distance >= TOOL_WINDOW_TAB_DRAG_THRESHOLD) {
        moved = true;
        setTabDragState(makeDragState(moveEvent));
      }
    };

    const handlePointerUp = (upEvent: globalThis.PointerEvent) => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      setTabDragState(null);

      if (!moved) {
        return;
      }

      const rootRect = rootRef.current?.getBoundingClientRect();
      const dockSide = getToolWindowTabDockSide(upEvent, rootRect);
      if (dockSide && (source.kind !== "dock" || source.side !== dockSide)) {
        onMoveToolWindow(id, dockSide);
        return;
      }

      const reorderTarget = getToolWindowTabReorderTarget(
        upEvent,
        id,
        sourceGroupElement,
        rootRect,
      );
      if (reorderTarget) {
        onReorderToolWindowTab(
          source,
          id,
          reorderTarget.targetId,
          reorderTarget.placement,
        );
        return;
      }

      if (dockSide) {
        return;
      }

      const targetModalId = getFloatingModalIdAtPoint(
        upEvent.clientX,
        upEvent.clientY,
      );
      if (
        targetModalId &&
        (source.kind !== "floating" || source.modalId !== targetModalId)
      ) {
        onMoveToolWindowToFloatingModal(id, targetModalId);
        return;
      }

      if (sourceGroupRect && isPointInsideRect(upEvent, sourceGroupRect)) {
        return;
      }

      const width = FLOATING_TOOL_WINDOW_WIDTH;
      const height = FLOATING_TOOL_WINDOW_HEIGHT;
      const x = rootRect
        ? Math.min(
            Math.max(upEvent.clientX - rootRect.left - 24, 0),
            Math.max(0, rootRect.width - width),
          )
        : 80;
      const y = rootRect
        ? Math.min(
            Math.max(upEvent.clientY - rootRect.top - 16, 0),
            Math.max(0, rootRect.height - height),
          )
        : 72;

      onCreateFloatingToolWindow(id, { x, y, width, height });
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
  }

  return (
    <div ref={rootRef} className="db-surface-app relative h-full overflow-hidden">
      <div className="flex h-full flex-col">
        <header
          className={`db-header-bar relative ${
            isAppMenuOpen ? "z-50" : "z-10"
          } flex h-10 shrink-0 items-center gap-3 border-b px-3 backdrop-blur-xl`}
        >
          {isAppMenuOpen ? (
            <div className="flex min-w-0 flex-1 items-center">
              {appMenu}
            </div>
          ) : (
            <>
              {appMenu}
              <span className="db-kicker text-xs font-semibold uppercase tracking-[0.28em]">
                DBadger
              </span>
              <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
                {activeQueryTab ? (
                  <span className="db-text-secondary truncate text-xs">
                    {activeQueryTab.title}
                    {activeQueryTabConnection ? (
                      <span className="db-text-subtle ml-1.5">
                        {databaseLabel(activeQueryTabConnection.kind)}
                      </span>
                    ) : null}
                  </span>
                ) : null}
                {dirtyFileCount > 0 ? (
                  <span className="rounded-full bg-[color:var(--db-accent-soft-bg)] px-2 py-0.5 text-[10px] font-semibold db-text-accent">
                    {dirtyFileCount} unsaved
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Settings"
                className="db-text-secondary inline-flex h-8 w-8 items-center justify-center rounded-lg text-sm transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
                onClick={onOpenSettings}
              >
                <LuSettings aria-hidden="true" />
              </button>
              <button
                type="button"
                className="db-text-secondary inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
                onClick={onReloadApp}
              >
                <LuRefreshCw aria-hidden="true" />
                Reload
              </button>
            </>
          )}
        </header>

        <div className="min-h-0 flex-1">
          {loadingConnections ? (
            <div className="db-frame flex h-full items-center justify-center border">
              <p className="db-text-muted text-sm">Loading connections…</p>
            </div>
          ) : (
            <div className="db-frame h-full overflow-hidden border">
              <ErrorBoundary>
                <div className="flex h-full min-w-0">
                  <ToolWindowHost
                    side="left"
                    layout={settings.layout.toolWindows}
                    context={toolWindowContext}
                    onClose={onCloseToolWindow}
                    onSelect={onSelectToolWindow}
                    onWidthCommit={onToolWindowWidthCommit}
                    onTabPointerDown={handleToolWindowTabPointerDown}
                  />
                  <div className="min-h-0 min-w-0 flex-1">
                    <SplitPane
                      direction="vertical"
                      defaultRatio={settings.layout.editorResultsPaneRatio}
                      minPrimary={300}
                      minSecondary={220}
                      onRatioCommit={onEditorResultsRatioCommit}
                    >
                      <QueryTabs {...queryTabsProps} />
                      <ErrorBoundary>
                        <ResultsPanel {...resultsPanelProps} />
                      </ErrorBoundary>
                    </SplitPane>
                  </div>
                  <ToolWindowHost
                    side="right"
                    layout={settings.layout.toolWindows}
                    context={toolWindowContext}
                    onClose={onCloseToolWindow}
                    onSelect={onSelectToolWindow}
                    onWidthCommit={onToolWindowWidthCommit}
                    onTabPointerDown={handleToolWindowTabPointerDown}
                  />
                </div>
              </ErrorBoundary>
            </div>
          )}
        </div>
      </div>
      <ToolWindowFloatingLayer
        layout={settings.layout.toolWindows}
        context={toolWindowContext}
        onClose={onCloseToolWindow}
        onSelect={onSelectFloatingToolWindow}
        onMove={onMoveFloatingToolWindowModal}
        onResize={onResizeFloatingToolWindowModal}
        onRaise={onRaiseFloatingToolWindowModal}
        onDock={onDockFloatingToolWindowModal}
        onTabPointerDown={handleToolWindowTabPointerDown}
      />
      <ToolWindowTabDragOverlay dragState={tabDragState} />
    </div>
  );
}

function ToolWindowTabDragOverlay({
  dragState,
}: {
  dragState: ToolWindowTabDragState | null;
}) {
  if (!dragState) {
    return null;
  }

  const targetLabel =
    dragState.target.kind === "reorder"
      ? "Reorder tab"
      : dragState.target.kind === "dock"
      ? `Move to ${dragState.target.side} pane`
      : dragState.target.kind === "floating"
      ? "Group with window"
      : dragState.target.kind === "source"
        ? "Return to current window"
        : "New floating window";

  return (
    <div
      data-testid="tool-window-tab-drag-overlay"
      className="pointer-events-none absolute inset-0 z-[45]"
    >
      <DragZone
        rect={{
          left: 0,
          top: 0,
          width: TOOL_WINDOW_TAB_DOCK_ZONE_WIDTH,
          height: "100%",
        }}
        active={
          dragState.target.kind === "dock" && dragState.target.side === "left"
        }
        testId="tool-window-tab-drag-left-dock-zone"
      />
      <DragZone
        rect={{
          left: `calc(100% - ${TOOL_WINDOW_TAB_DOCK_ZONE_WIDTH}px)`,
          top: 0,
          width: TOOL_WINDOW_TAB_DOCK_ZONE_WIDTH,
          height: "100%",
        }}
        active={
          dragState.target.kind === "dock" && dragState.target.side === "right"
        }
        testId="tool-window-tab-drag-right-dock-zone"
      />
      {dragState.sourceRect ? (
        <DragZone
          rect={dragState.sourceRect}
          active={dragState.target.kind === "source"}
          testId="tool-window-tab-drag-source-zone"
        />
      ) : null}
      {dragState.target.kind === "floating" ? (
        <DragZone
          rect={dragState.target.rect}
          active
          testId="tool-window-tab-drag-target-zone"
        />
      ) : null}
      {dragState.target.kind === "reorder" ? (
        <div
          data-testid="tool-window-tab-drag-insertion-marker"
          className="absolute w-0.5 rounded-full bg-[color:var(--db-accent)] shadow-[var(--db-shadow-soft)]"
          style={{
            left: `${dragState.target.markerRect.left}px`,
            top: `${dragState.target.markerRect.top}px`,
            height: `${dragState.target.markerRect.height}px`,
          }}
        />
      ) : null}
      <div
        data-testid="tool-window-tab-drag-ghost"
        className="db-panel absolute max-w-64 rounded-full border border-[color:var(--db-accent)] px-3 py-2 text-xs shadow-[var(--db-shadow-strong)]"
        style={{
          left: `${dragState.cursorX}px`,
          top: `${dragState.cursorY}px`,
          transform: "translate(12px, 12px)",
        }}
      >
        <div className="db-text-primary truncate font-medium">{dragState.label}</div>
        <div className="db-text-muted mt-0.5 text-[10px] uppercase tracking-[0.14em]">
          {targetLabel}
        </div>
      </div>
    </div>
  );
}

function DragZone({
  rect,
  active,
  testId,
}: {
  rect: RelativeRect | CssRect;
  active: boolean;
  testId: string;
}) {
  return (
    <div
      data-testid={testId}
      className={`absolute rounded-xl border-2 ${
        active
          ? "border-[color:var(--db-accent)] bg-[color:var(--db-surface-selected)]"
          : "border-dashed border-[color:var(--db-accent-border)] bg-transparent"
      }`}
      style={{
        left: cssLength(rect.left),
        top: cssLength(rect.top),
        width: cssLength(rect.width),
        height: cssLength(rect.height),
      }}
    />
  );
}

function cssLength(value: number | string) {
  return typeof value === "number" ? `${value}px` : value;
}

function getFloatingModalIdAtPoint(clientX: number, clientY: number) {
  return document
    .elementsFromPoint(clientX, clientY)
    .map((element) =>
      element instanceof HTMLElement
        ? element.dataset.toolWindowFloatingModalId
        : undefined,
    )
    .find((id): id is string => typeof id === "string" && id.length > 0);
}

function getFloatingModalElementAtPoint(clientX: number, clientY: number) {
  return document
    .elementsFromPoint(clientX, clientY)
    .find(
      (element): element is HTMLElement =>
        element instanceof HTMLElement &&
        typeof element.dataset.toolWindowFloatingModalId === "string" &&
        element.dataset.toolWindowFloatingModalId.length > 0,
    );
}

function getToolWindowTabDragTarget(
  event: globalThis.PointerEvent,
  source: ToolWindowTabDragSource,
  id: ToolWindowId,
  sourceGroupElement: Element | null,
  sourceGroupRect: DOMRect | undefined,
  rootRect: DOMRect | undefined,
): ToolWindowTabDragTarget {
  const dockSide = getToolWindowTabDockSide(event, rootRect);
  if (dockSide && (source.kind !== "dock" || source.side !== dockSide)) {
    return { kind: "dock", side: dockSide };
  }

  const reorderTarget = getToolWindowTabReorderTarget(
    event,
    id,
    sourceGroupElement,
    rootRect,
  );
  if (reorderTarget) {
    return {
      kind: "reorder",
      ...reorderTarget,
    };
  }

  if (dockSide) {
    return { kind: "source" };
  }

  const targetModalElement = getFloatingModalElementAtPoint(
    event.clientX,
    event.clientY,
  );
  const targetModalId = targetModalElement?.dataset.toolWindowFloatingModalId;

  if (
    targetModalElement &&
    targetModalId &&
    (source.kind !== "floating" || source.modalId !== targetModalId)
  ) {
    return {
      kind: "floating",
      modalId: targetModalId,
      rect: rootRect
        ? toRelativeRect(targetModalElement.getBoundingClientRect(), rootRect)
        : toRelativeRect(targetModalElement.getBoundingClientRect()),
    };
  }

  if (sourceGroupRect && isPointInsideRect(event, sourceGroupRect)) {
    return { kind: "source" };
  }

  return { kind: "workspace" };
}

interface CssRect {
  left: number | string;
  top: number | string;
  width: number | string;
  height: number | string;
}

function getToolWindowTabReorderTarget(
  event: globalThis.PointerEvent,
  id: ToolWindowId,
  sourceGroupElement: Element | null,
  rootRect: DOMRect | undefined,
):
  | {
      targetId: ToolWindowId;
      placement: ToolWindowTabPlacement;
      markerRect: RelativeRect;
    }
  | null {
  if (!sourceGroupElement || !rootRect) {
    return null;
  }

  const sourceTabStrip = sourceGroupElement.querySelector<HTMLElement>(
    "[data-tool-window-tab-strip]",
  );
  if (!sourceTabStrip) {
    return null;
  }

  const targetTabElement = document
    .elementsFromPoint(event.clientX, event.clientY)
    .find(
      (element): element is HTMLElement =>
        element instanceof HTMLElement &&
        element.dataset.toolWindowTabId !== undefined,
    );

  const targetId = normalizeToolWindowTabId(targetTabElement?.dataset.toolWindowTabId);
  if (
    targetTabElement &&
    targetId &&
    targetTabElement.closest("[data-tool-window-group]") === sourceGroupElement
  ) {
    return createTabInsertionTarget(
      targetTabElement,
      targetId,
      id,
      event.clientX,
      rootRect,
    );
  }

  if (!isPointInsideRect(event, sourceTabStrip.getBoundingClientRect())) {
    return null;
  }

  const tabElements = getSourceTabElements(sourceGroupElement);
  const targetBeforePointer = tabElements.find(({ rect }) =>
    event.clientX < rect.left + rect.width / 2
  );
  const targetByPosition =
    targetBeforePointer ?? tabElements[tabElements.length - 1];

  if (!targetByPosition) {
    return null;
  }

  return createTabInsertionTarget(
    targetByPosition.element,
    targetByPosition.id,
    id,
    event.clientX,
    rootRect,
    targetBeforePointer ? undefined : "after",
  );
}

function createTabInsertionTarget(
  targetTabElement: HTMLElement,
  targetId: ToolWindowId,
  draggedId: ToolWindowId,
  clientX: number,
  rootRect: DOMRect,
  forcedPlacement?: ToolWindowTabPlacement,
):
  | {
      targetId: ToolWindowId;
      placement: ToolWindowTabPlacement;
      markerRect: RelativeRect;
    }
  | null {
  if (targetId === draggedId) {
    return null;
  }

  const targetRect = targetTabElement.getBoundingClientRect();
  const placement = forcedPlacement ??
    (clientX < targetRect.left + targetRect.width / 2 ? "before" : "after");
  const markerLeft = placement === "before" ? targetRect.left : targetRect.right;

  return {
    targetId,
    placement,
    markerRect: {
      left: Math.round(markerLeft - rootRect.left),
      top: Math.round(targetRect.top - rootRect.top),
      width: 2,
      height: Math.round(targetRect.height),
    },
  };
}

interface SourceTabElement {
  element: HTMLElement;
  id: ToolWindowId;
  rect: DOMRect;
}

function getSourceTabElements(sourceGroupElement: Element): SourceTabElement[] {
  return Array.from(
    sourceGroupElement.querySelectorAll<HTMLElement>("[data-tool-window-tab-id]"),
  ).flatMap((element) => {
    const id = normalizeToolWindowTabId(element.dataset.toolWindowTabId);

    return id
      ? [{
          element,
          id,
          rect: element.getBoundingClientRect(),
        }]
      : [];
  });
}

function normalizeToolWindowTabId(value: unknown): ToolWindowId | undefined {
  return typeof value === "string" && value in TOOL_WINDOW_REGISTRY
    ? (value as ToolWindowId)
    : undefined;
}

function getToolWindowTabDockSide(
  event: globalThis.PointerEvent,
  rootRect: DOMRect | undefined,
): ToolWindowSide | null {
  if (!rootRect) {
    return null;
  }

  if (event.clientX - rootRect.left <= TOOL_WINDOW_TAB_DOCK_ZONE_WIDTH) {
    return "left";
  }

  if (rootRect.right - event.clientX <= TOOL_WINDOW_TAB_DOCK_ZONE_WIDTH) {
    return "right";
  }

  return null;
}

function toRelativeRect(rect: DOMRect, rootRect?: DOMRect): RelativeRect {
  return {
    left: Math.round(rect.left - (rootRect?.left ?? 0)),
    top: Math.round(rect.top - (rootRect?.top ?? 0)),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

function isPointInsideRect(
  event: globalThis.PointerEvent,
  rect: DOMRect,
) {
  return (
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom
  );
}
