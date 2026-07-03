import {
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { ToolWindowFrame } from "./ToolWindowFrame";
import {
  TOOL_WINDOW_REGISTRY,
  getActiveToolWindowIdForSide,
  getOpenToolWindowIdsForSide,
  normalizeToolWindowWidth,
  type ToolWindowRenderContext,
} from "../lib/toolWindows";
import type {
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
  ToolWindowTabDragSource,
} from "../types";

const MIN_CENTER_WIDTH = 360;

interface ToolWindowHostProps {
  side: ToolWindowSide;
  layout: ToolWindowLayoutState;
  context: ToolWindowRenderContext;
  onClose: (id: ToolWindowId) => void;
  onSelect: (side: ToolWindowSide, id: ToolWindowId) => void;
  onWidthCommit: (id: ToolWindowId, side: ToolWindowSide, width: number) => void;
  onTabPointerDown?: (
    source: ToolWindowTabDragSource,
    id: ToolWindowId,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
}

interface ActiveToolWindowHostProps {
  side: ToolWindowSide;
  layout: ToolWindowLayoutState;
  context: ToolWindowRenderContext;
  activeId: ToolWindowId;
  visibleIds: ToolWindowId[];
  onClose: (id: ToolWindowId) => void;
  onSelect: (side: ToolWindowSide, id: ToolWindowId) => void;
  onWidthCommit: (id: ToolWindowId, side: ToolWindowSide, width: number) => void;
  onTabPointerDown?: (
    source: ToolWindowTabDragSource,
    id: ToolWindowId,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
}

export function ToolWindowHost({
  side,
  layout,
  context,
  onClose,
  onSelect,
  onWidthCommit,
  onTabPointerDown,
}: ToolWindowHostProps) {
  const activeId = getActiveToolWindowIdForSide(layout, side);
  const visibleIds = getOpenToolWindowIdsForSide(layout, side);

  if (!activeId || visibleIds.length === 0) {
    return null;
  }

  return (
    <ActiveToolWindowHost
      side={side}
      layout={layout}
      context={context}
      activeId={activeId}
      visibleIds={visibleIds}
      onClose={onClose}
      onSelect={onSelect}
      onWidthCommit={onWidthCommit}
      onTabPointerDown={onTabPointerDown}
    />
  );
}

function ActiveToolWindowHost({
  side,
  layout,
  context,
  activeId,
  visibleIds,
  onClose,
  onSelect,
  onWidthCommit,
  onTabPointerDown,
}: ActiveToolWindowHostProps) {
  const definition = TOOL_WINDOW_REGISTRY[activeId];
  const dock = side === "left" ? layout.leftDock : layout.rightDock;
  const defaultWidth = dock.width ?? definition.defaultWidth;
  const [width, setWidth] = useState(defaultWidth);
  const widthRef = useRef(defaultWidth);
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setWidth(defaultWidth);
  }, [defaultWidth]);

  useEffect(() => {
    widthRef.current = width;
  }, [width]);

  function clampWidth(nextWidth: number) {
    const workspaceRect = hostRef.current?.parentElement?.getBoundingClientRect();
    const maxWidth = workspaceRect
      ? Math.max(definition.minWidth, workspaceRect.width - MIN_CENTER_WIDTH)
      : undefined;

    return normalizeToolWindowWidth(
      maxWidth === undefined ? nextWidth : Math.min(nextWidth, maxWidth),
    );
  }

  const handlePointerMove = useEffectEvent((event: PointerEvent) => {
    const workspaceRect = hostRef.current?.parentElement?.getBoundingClientRect();

    if (!workspaceRect) {
      return;
    }

    const nextWidth =
      side === "left"
        ? event.clientX - workspaceRect.left
        : workspaceRect.right - event.clientX;

    setWidth(clampWidth(nextWidth));
  });

  function beginDrag() {
    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove); // eslint-disable-line react-hooks/rules-of-hooks -- useEffectEvent is stable
      window.removeEventListener("pointerup", handlePointerUp);
      onWidthCommit(activeId, side, widthRef.current);
    };

    window.addEventListener("pointermove", handlePointerMove); // eslint-disable-line react-hooks/rules-of-hooks -- useEffectEvent is stable
    window.addEventListener("pointerup", handlePointerUp, { once: true });

    const activeElement = document.activeElement as HTMLElement | null;
    activeElement?.blur();
  }

  const Component = definition.component as ComponentType<Record<string, unknown>>;
  const componentProps = definition.getProps(context) as Record<string, unknown>;

  const resizer = (
    <button
      type="button"
      aria-label={`Resize ${definition.title}`}
      className="db-resizer group relative w-1.5 shrink-0 cursor-col-resize border-0 transition-colors"
      onPointerDown={() => beginDrag()}
    >
      <span className="db-resizer-thumb absolute left-1/2 top-1/2 h-16 w-px -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors" />
    </button>
  );

  return (
    <div
      ref={hostRef}
      data-tool-window-group="dock"
      className="flex h-full shrink-0"
      style={{ width: `${width}px` }}
    >
      {side === "right" ? resizer : null}
      <div className="min-h-0 flex-1 overflow-hidden">
        <ToolWindowFrame
          side={side}
          title={definition.title}
          activeId={activeId}
          visibleIds={visibleIds}
          getLabel={(id) => TOOL_WINDOW_REGISTRY[id].title}
          onSelect={(id) => onSelect(side, id)}
          onClose={() => onClose(activeId)}
          onTabPointerDown={(id, event) =>
            onTabPointerDown?.({ kind: "dock", side }, id, event)
          }
          actions={definition.getActions?.(context)}
        >
          <Component {...componentProps} />
        </ToolWindowFrame>
      </div>
      {side === "left" ? resizer : null}
    </div>
  );
}
