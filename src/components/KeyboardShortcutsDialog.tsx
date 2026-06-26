import type { CommandShortcutSection } from "../lib/commands/types";

interface KeyboardShortcutsDialogProps {
  open: boolean;
  sections: CommandShortcutSection[];
  onClose: () => void;
}

export function KeyboardShortcutsDialog({
  open,
  sections,
  onClose,
}: KeyboardShortcutsDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div className="db-panel m-auto w-[min(680px,94vw)] rounded-[28px] border p-6 shadow-[var(--db-shadow-strong)]">
        <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
          Help
        </p>
        <h2 className="db-text-primary mt-2 font-display text-2xl">
          Keyboard Shortcuts
        </h2>
        <p className="db-text-secondary mt-3 text-sm leading-6">
          Menu command shortcuts currently available in DBadger.
        </p>
        <div className="mt-6 grid max-h-[60vh] gap-4 overflow-auto pr-1 md:grid-cols-2">
          {sections.map((section) => (
            <section
              key={section.id}
              className="db-panel-soft rounded-2xl border border-[color:var(--db-border-strong)] p-4"
            >
              <h3 className="db-text-primary text-sm font-semibold">{section.label}</h3>
              <div className="mt-3 space-y-2">
                {section.items.map((item) => (
                  <div
                    key={item.commandId}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="db-text-secondary min-w-0 truncate">
                      {item.label}
                    </span>
                    <kbd className="db-badge shrink-0 rounded-full px-2 py-1 text-[10px] uppercase tracking-[0.14em]">
                      {item.shortcut}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            className="db-button-secondary"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
