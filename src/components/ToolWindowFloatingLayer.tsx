import {
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useState,
} from "react";

import { ToolWindowFrame } from "./ToolWindowFrame";
import {
  TOOL_WINDOW_REGISTRY,
  type ToolWindowFloatingModalGeometry,
  type ToolWindowRenderContext,
} from "../lib/toolWindows";
import type {
  ToolWindowFloatingModalState,
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
  ToolWindowTabDragSource,
} from "../types";

export const FLOATING_MODAL_EDGE_DOCK_THRESHOLD = 48;
const MIN_FLOATING_WIDTH = 260;
const MIN_FLOATING_HEIGHT = 180;

type ResizeHandle = "left" | "right" | "top" | "bottom" | "bottomRight";

interface ToolWindowFloatingLayerProps {
  layout: ToolWindowLayoutState;
  context: ToolWindowRenderContext;
  onClose: (id: ToolWindowId) => void;
  onSelect: (modalId: string, id: ToolWindowId) => void;
  onMove: (modalId: string, x: number, y: number) => void;
  onResize: (modalId: string, geometry: ToolWindowFloatingModalGeometry) => void;
  onRaise: (modalId: string) => void;
  onDock: (modalId: string, side: ToolWindowSide) => void;
  onTabPointerDown: (
    source: ToolWindowTabDragSource,
    id: ToolWindowId,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
}

export function ToolWindowFloatingLayer({
  layout,
  context,
  onClose,
  onSelect,
  onMove,
  onResize,
  onRaise,
  onDock,
  onTabPointerDown,
}: ToolWindowFloatingLayerProps) {
  const [liveGeometry, setLiveGeometry] = useState<
    Record<string, ToolWindowFloatingModalGeometry>
  >({});
  const [dropSide, setDropSide] = useState<ToolWindowSide | null>(null);

  const visibleModals = layout.floatingModals.filter((modal) =>
    modal.order.some((id) => layout.openIds.includes(id)),
  );

  useEffect(() => {
    setLiveGeometry((current) => {
      const modalsById = new Map(
        layout.floatingModals.map((modal) => [modal.id, modal]),
      );
      let changed = false;
      const next = { ...current };

      for (const [modalId, geometry] of Object.entries(current)) {
        const modal = modalsById.get(modalId);

        if (!modal || geometryMatchesModal(geometry, modal)) {
          delete next[modalId];
          changed = true;
        }
      }

      return changed ? next : current;
    });
  }, [layout.floatingModals]);

  if (visibleModals.length === 0) {
    return null;
  }

  function getLayerRect() {
    return document
      .querySelector("[data-tool-window-floating-layer]")
      ?.getBoundingClientRect();
  }

  function geometryFor(modal: ToolWindowFloatingModalState) {
    return liveGeometry[modal.id] ?? modal;
  }

  function beginMove(
    modal: ToolWindowFloatingModalState,
    event: ReactPointerEvent<HTMLElement>,
  ) {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    const rect = getLayerRect();
    if (!rect) {
      return;
    }

    const startX = event.clientX;
    const startY = event.clientY;
    const startGeometry = geometryFor(modal);
    let latestGeometry = startGeometry;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const next = clampGeometry(
        {
          ...startGeometry,
          x: startGeometry.x + moveEvent.clientX - startX,
          y: startGeometry.y + moveEvent.clientY - startY,
        },
        rect,
      );
      latestGeometry = next;
      setLiveGeometry((current) => ({ ...current, [modal.id]: next }));
      setDropSide(getEdgeDockSide(moveEvent.clientX, rect));
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      const edgeSide = getEdgeDockSide(upEvent.clientX, rect);
      const committed = latestGeometry;
      setDropSide(null);

      if (edgeSide) {
        onDock(modal.id, edgeSide);
        return;
      }

      onMove(modal.id, committed.x, committed.y);
    };

    onRaise(modal.id);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });

    const activeElement = document.activeElement as HTMLElement | null;
    activeElement?.blur();
  }

  function beginResize(
    modal: ToolWindowFloatingModalState,
    handle: ResizeHandle,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const rect = getLayerRect();
    if (!rect) {
      return;
    }

    const startX = event.clientX;
    const startY = event.clientY;
    const startGeometry = geometryFor(modal);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      setLiveGeometry((current) => ({
        ...current,
        [modal.id]: resizeGeometry(startGeometry, handle, dx, dy, rect),
      }));
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      const dx = upEvent.clientX - startX;
      const dy = upEvent.clientY - startY;
      const committed = resizeGeometry(startGeometry, handle, dx, dy, rect);
      setLiveGeometry((current) => ({ ...current, [modal.id]: committed }));
      onResize(modal.id, committed);
    };

    onRaise(modal.id);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
  }

  return (
    <div
      data-tool-window-floating-layer
      className="pointer-events-none absolute inset-0 z-40"
    >
      {dropSide ? (
        <div
          data-testid={`floating-${dropSide}-dock-zone`}
          className={`pointer-events-none absolute top-0 h-full w-12 border-2 border-[color:var(--db-accent)] bg-[color:var(--db-surface-selected)] ${
            dropSide === "left" ? "left-0 border-l-0" : "right-0 border-r-0"
          }`}
        />
      ) : null}
      {visibleModals.map((modal) => (
        <FloatingModal
          key={modal.id}
          modal={modal}
          geometry={geometryFor(modal)}
          context={context}
          openIds={layout.openIds}
          onClose={onClose}
          onSelect={(id) => onSelect(modal.id, id)}
          onRaise={() => onRaise(modal.id)}
          onHeaderPointerDown={(event) => beginMove(modal, event)}
          onResizePointerDown={(handle, event) => beginResize(modal, handle, event)}
          onTabPointerDown={(id, event) =>
            onTabPointerDown({ kind: "floating", modalId: modal.id }, id, event)
          }
        />
      ))}
    </div>
  );
}

interface FloatingModalProps {
  modal: ToolWindowFloatingModalState;
  geometry: ToolWindowFloatingModalGeometry;
  context: ToolWindowRenderContext;
  openIds: ToolWindowId[];
  onClose: (id: ToolWindowId) => void;
  onSelect: (id: ToolWindowId) => void;
  onRaise: () => void;
  onHeaderPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onResizePointerDown: (
    handle: ResizeHandle,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
  onTabPointerDown: (
    id: ToolWindowId,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
}

function FloatingModal({
  modal,
  geometry,
  context,
  openIds,
  onClose,
  onSelect,
  onRaise,
  onHeaderPointerDown,
  onResizePointerDown,
  onTabPointerDown,
}: FloatingModalProps) {
  const visibleIds = modal.order.filter((id) => openIds.includes(id));
  const activeId =
    modal.activeId && visibleIds.includes(modal.activeId)
      ? modal.activeId
      : visibleIds[0];

  if (!activeId) {
    return null;
  }

  const definition = TOOL_WINDOW_REGISTRY[activeId];
  const Component = definition.component as ComponentType<Record<string, unknown>>;
  const componentProps = definition.getProps(context) as Record<string, unknown>;

  return (
    <div
      data-tool-window-group="floating"
      data-tool-window-floating-modal-id={modal.id}
      className="pointer-events-auto absolute overflow-hidden rounded-lg shadow-[var(--db-shadow-strong)]"
      style={{
        left: `${geometry.x}px`,
        top: `${geometry.y}px`,
        width: `${geometry.width}px`,
        height: `${geometry.height}px`,
        zIndex: 60 + modal.zIndex,
      }}
      onPointerDownCapture={onRaise}
    >
      <ToolWindowFrame
        side="floating"
        title={definition.title}
        activeId={activeId}
        visibleIds={visibleIds}
        getLabel={(id) => TOOL_WINDOW_REGISTRY[id].title}
        onSelect={onSelect}
        onClose={() => onClose(activeId)}
        onHeaderPointerDown={onHeaderPointerDown}
        onTabPointerDown={onTabPointerDown}
        actions={definition.getActions?.(context)}
      >
        <Component {...componentProps} />
      </ToolWindowFrame>
      <ResizeHandleButton label="Resize left edge" className="left-0 top-0 h-full w-2 cursor-ew-resize" onPointerDown={(event) => onResizePointerDown("left", event)} />
      <ResizeHandleButton label="Resize right edge" className="right-0 top-0 h-full w-2 cursor-ew-resize" onPointerDown={(event) => onResizePointerDown("right", event)} />
      <ResizeHandleButton label="Resize top edge" className="left-0 top-0 h-2 w-full cursor-ns-resize" onPointerDown={(event) => onResizePointerDown("top", event)} />
      <ResizeHandleButton label="Resize bottom edge" className="bottom-0 left-0 h-2 w-full cursor-ns-resize" onPointerDown={(event) => onResizePointerDown("bottom", event)} />
      <ResizeHandleButton label="Resize bottom right corner" className="bottom-0 right-0 h-4 w-4 cursor-nwse-resize" onPointerDown={(event) => onResizePointerDown("bottomRight", event)} />
    </div>
  );
}

interface ResizeHandleButtonProps {
  label: string;
  className: string;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}

function ResizeHandleButton({
  label,
  className,
  onPointerDown,
}: ResizeHandleButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`absolute border-0 bg-transparent p-0 ${className}`}
      onPointerDown={onPointerDown}
    />
  );
}

function getEdgeDockSide(clientX: number, rect: DOMRect): ToolWindowSide | null {
  if (clientX - rect.left <= FLOATING_MODAL_EDGE_DOCK_THRESHOLD) {
    return "left";
  }

  if (rect.right - clientX <= FLOATING_MODAL_EDGE_DOCK_THRESHOLD) {
    return "right";
  }

  return null;
}

function geometryMatchesModal(
  geometry: ToolWindowFloatingModalGeometry,
  modal: ToolWindowFloatingModalState,
) {
  return (
    geometry.x === modal.x &&
    geometry.y === modal.y &&
    geometry.width === modal.width &&
    geometry.height === modal.height
  );
}

function resizeGeometry(
  start: ToolWindowFloatingModalGeometry,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  rect: DOMRect,
) {
  let next = { ...start };

  if (handle === "left") {
    next = { ...next, x: start.x + dx, width: start.width - dx };
  }
  if (handle === "right" || handle === "bottomRight") {
    next = { ...next, width: start.width + dx };
  }
  if (handle === "top") {
    next = { ...next, y: start.y + dy, height: start.height - dy };
  }
  if (handle === "bottom" || handle === "bottomRight") {
    next = { ...next, height: start.height + dy };
  }

  const right = start.x + start.width;
  const bottom = start.y + start.height;
  next.width = Math.max(MIN_FLOATING_WIDTH, next.width);
  next.height = Math.max(MIN_FLOATING_HEIGHT, next.height);

  if (handle === "left") {
    next.x = right - next.width;
  }
  if (handle === "top") {
    next.y = bottom - next.height;
  }

  return clampGeometry(next, rect);
}

function clampGeometry(
  geometry: ToolWindowFloatingModalGeometry,
  rect: DOMRect,
): ToolWindowFloatingModalGeometry {
  const width = Math.min(Math.max(geometry.width, MIN_FLOATING_WIDTH), rect.width);
  const height = Math.min(Math.max(geometry.height, MIN_FLOATING_HEIGHT), rect.height);

  return {
    x: Math.round(Math.min(Math.max(geometry.x, 0), Math.max(0, rect.width - width))),
    y: Math.round(Math.min(Math.max(geometry.y, 0), Math.max(0, rect.height - height))),
    width: Math.round(width),
    height: Math.round(height),
  };
}
