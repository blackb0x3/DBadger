import { useEffect, useRef, useState } from "react";

import type { ToolWindowSide } from "../types";

interface AppMenuProps {
  onOpenFile: () => void;
  onSave: () => Promise<boolean>;
  onSaveAs: () => Promise<boolean>;
  onSaveAll: () => Promise<number>;
  onNewTab: () => void;
  onSettings: () => void;
  onClose: () => void;
  onRunQuery: () => void;
  onCancelQuery: () => void;
  running: boolean;
  navigatorOpen: boolean;
  navigatorSide: ToolWindowSide;
  onToggleNavigator: () => void;
  onMoveNavigator: (side: ToolWindowSide) => void;
}

export function AppMenu({
  onOpenFile,
  onSave,
  onSaveAs,
  onSaveAll,
  onNewTab,
  onSettings,
  onClose,
  onRunQuery,
  onCancelQuery,
  running,
  navigatorOpen,
  navigatorSide,
  onToggleNavigator,
  onMoveNavigator,
}: AppMenuProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  function invoke(action: () => void | Promise<unknown>) {
    setOpen(false);
    void action();
  }

  return (
    <div className="relative z-10" ref={menuRef}>
      <button
        type="button"
        className="db-text-secondary flex h-8 w-8 items-center justify-center rounded-lg transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Menu"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <line x1="3" y1="4.5" x2="15" y2="4.5" />
          <line x1="3" y1="9" x2="15" y2="9" />
          <line x1="3" y1="13.5" x2="15" y2="13.5" />
        </svg>
      </button>

      {open && (
        <div className="db-menu absolute left-0 top-full z-50 mt-1 w-56 rounded-xl border py-1">
          <div className="db-text-muted px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em]">
            File
          </div>
          <MenuItem label="Open File" shortcut="Ctrl+O" onClick={() => invoke(onOpenFile)} />
          <MenuItem label="Save" shortcut="Ctrl+S" onClick={() => invoke(onSave)} />
          <MenuItem label="Save As" shortcut="Ctrl+Shift+S" onClick={() => invoke(onSaveAs)} />
          <MenuItem label="Save All" shortcut="Ctrl+Alt+S" onClick={() => invoke(onSaveAll)} />
          <MenuItem label="New Tab" shortcut="Ctrl+T" onClick={() => invoke(onNewTab)} />
          <div className="my-1 border-t border-[color:var(--db-border-strong)]" />
          <MenuItem label="Settings" onClick={() => invoke(onSettings)} />
          <MenuItem label="Close DBadger" onClick={() => invoke(onClose)} />

          <div className="my-1 border-t border-[color:var(--db-border-strong)]" />
          <div className="db-text-muted px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em]">
            Tool windows
          </div>
          <MenuItem
            label="Navigator"
            onClick={() => invoke(onToggleNavigator)}
            checked={navigatorOpen}
          />
          <MenuItem
            label="Move Navigator Left"
            onClick={() => invoke(() => onMoveNavigator("left"))}
            disabled={navigatorSide === "left"}
          />
          <MenuItem
            label="Move Navigator Right"
            onClick={() => invoke(() => onMoveNavigator("right"))}
            disabled={navigatorSide === "right"}
          />

          <div className="my-1 border-t border-[color:var(--db-border-strong)]" />
          <div className="db-text-muted px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em]">
            Run
          </div>
          <MenuItem
            label="Run Query"
            shortcut="Ctrl+Enter"
            onClick={() => invoke(onRunQuery)}
            disabled={running}
          />
          <MenuItem
            label="Cancel Query"
            onClick={() => invoke(onCancelQuery)}
            disabled={!running}
          />
        </div>
      )}
    </div>
  );
}

function MenuItem({
  label,
  shortcut,
  onClick,
  disabled,
  checked,
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
  checked?: boolean;
}) {
  return (
    <button
      type="button"
      className="db-text-secondary flex w-full items-center justify-between px-3 py-1.5 text-left text-sm transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)] disabled:pointer-events-none disabled:text-[var(--db-text-subtle)]"
      onClick={onClick}
      disabled={disabled}
    >
      <span>{label}</span>
      {(shortcut || checked) ? (
        <span className="db-text-subtle ml-4 text-[11px]">
          {shortcut ?? (checked ? "✓" : "")}
        </span>
      ) : null}
    </button>
  );
}
