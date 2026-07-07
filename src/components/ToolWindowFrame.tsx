import type { PointerEvent, ReactNode } from "react";

import { ToolWindowTabs } from "./ToolWindowTabs";
import type { ToolWindowId, ToolWindowSide } from "../types";

interface ToolWindowFrameProps {
  side: ToolWindowSide | "floating";
  title: string;
  activeId?: ToolWindowId;
  visibleIds: ToolWindowId[];
  getLabel: (id: ToolWindowId) => string;
  onSelect: (id: ToolWindowId) => void;
  onClose: () => void;
  onHeaderPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  onTabPointerDown?: (id: ToolWindowId, event: PointerEvent<HTMLButtonElement>) => void;
  actions?: ReactNode;
  children: ReactNode;
}

export function ToolWindowFrame({
  side,
  title,
  activeId,
  visibleIds,
  getLabel,
  onSelect,
  onClose,
  onHeaderPointerDown,
  onTabPointerDown,
  actions,
  children,
}: ToolWindowFrameProps) {
  const floating = side === "floating";

  return (
    <section
      className={`db-panel-soft flex h-full min-h-0 flex-col ${
        floating
          ? "overflow-hidden rounded-lg border shadow-[inset_0_1px_0_color-mix(in_srgb,var(--db-text-primary)_6%,transparent)]"
          : side === "left"
            ? "border-r"
            : "border-l"
      }`}
    >
      <header
        className={`border-b border-[color:var(--db-border-strong)] px-3 py-3 ${
          onHeaderPointerDown ? "cursor-move select-none" : ""
        }`}
        onPointerDown={onHeaderPointerDown}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="db-text-muted text-[10px] font-semibold uppercase tracking-[0.18em]">
              Tool window
            </p>
            <h2 className="db-text-primary mt-1 truncate font-display text-lg">
              {title}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <div onPointerDown={(event) => event.stopPropagation()}>
              {actions}
            </div>
            <button
              type="button"
              aria-label="Hide"
              className="db-button-ghost db-button-icon"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={onClose}
              title="Hide"
            >
              <svg
                aria-hidden="true"
                fill="none"
                height="16"
                style={{ flexShrink: 0 }}
                viewBox="0 0 16 16"
                width="16"
              >
                <line
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2"
                  x1="2"
                  x2="14"
                  y1="8"
                  y2="8"
                />
              </svg>
            </button>
          </div>
        </div>
      </header>
      <ToolWindowTabs
        activeId={activeId}
        ids={visibleIds}
        getLabel={getLabel}
        onSelect={onSelect}
        onTabPointerDown={onTabPointerDown}
      />
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{children}</div>
    </section>
  );
}
