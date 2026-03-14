import { useEffect, useRef, useState } from "react";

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
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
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
        <div className="absolute left-0 top-full z-50 mt-1 w-56 rounded-xl border border-slate-800 bg-[#0c1321] py-1 shadow-[0_16px_48px_rgba(0,0,0,0.5)]">
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
            File
          </div>
          <MenuItem label="Open File" shortcut="Ctrl+O" onClick={() => invoke(onOpenFile)} />
          <MenuItem label="Save" shortcut="Ctrl+S" onClick={() => invoke(onSave)} />
          <MenuItem label="Save As" shortcut="Ctrl+Shift+S" onClick={() => invoke(onSaveAs)} />
          <MenuItem label="Save All" shortcut="Ctrl+Alt+S" onClick={() => invoke(onSaveAll)} />
          <MenuItem label="New Tab" shortcut="Ctrl+T" onClick={() => invoke(onNewTab)} />
          <div className="my-1 border-t border-slate-800" />
          <MenuItem label="Settings" onClick={() => invoke(onSettings)} />
          <MenuItem label="Close DBadger" onClick={() => invoke(onClose)} />

          <div className="my-1 border-t border-slate-800" />
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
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
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm text-slate-300 transition hover:bg-slate-800/60 hover:text-slate-100 disabled:pointer-events-none disabled:text-slate-600"
      onClick={onClick}
      disabled={disabled}
    >
      <span>{label}</span>
      {shortcut && (
        <span className="ml-4 text-[11px] text-slate-600">{shortcut}</span>
      )}
    </button>
  );
}
