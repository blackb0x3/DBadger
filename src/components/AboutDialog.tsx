interface AboutDialogProps {
  open: boolean;
  onClose: () => void;
}

export function AboutDialog({ open, onClose }: AboutDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div className="db-panel m-auto w-[min(520px,92vw)] rounded-[28px] border p-6 shadow-[var(--db-shadow-strong)]">
        <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
          About
        </p>
        <h2 className="db-text-primary mt-2 font-display text-2xl">
          DBadger
        </h2>
        <p className="db-text-secondary mt-3 text-sm leading-6">
          A local-first database workspace for query tabs, project files, and
          schema browsing.
        </p>
        <p className="db-text-muted mt-4 text-sm">
          Built with Tauri, React, and Monaco.
        </p>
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
