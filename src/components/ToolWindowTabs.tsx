import type { PointerEvent } from "react";

import type { ToolWindowId } from "../types";

interface ToolWindowTabsProps {
  activeId?: ToolWindowId;
  ids: ToolWindowId[];
  getLabel: (id: ToolWindowId) => string;
  onSelect: (id: ToolWindowId) => void;
  onTabPointerDown?: (id: ToolWindowId, event: PointerEvent<HTMLButtonElement>) => void;
}

export function ToolWindowTabs({
  activeId,
  ids,
  getLabel,
  onSelect,
  onTabPointerDown,
}: ToolWindowTabsProps) {
  if (ids.length < 2 && !onTabPointerDown) {
    return null;
  }

  return (
    <div
      data-tool-window-tab-strip
      className="flex items-center gap-1 border-b border-[color:var(--db-border-strong)] px-2 py-2"
    >
      {ids.map((id) => {
        const active = id === activeId;

        return (
          <button
            key={id}
            type="button"
            data-tool-window-tab-id={id}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              active
                ? "bg-[color:var(--db-surface-selected)] text-[var(--db-text-primary)]"
                : "db-text-secondary hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
            }`}
            onPointerDown={(event) => onTabPointerDown?.(id, event)}
            onClick={() => onSelect(id)}
          >
            {getLabel(id)}
          </button>
        );
      })}
    </div>
  );
}
