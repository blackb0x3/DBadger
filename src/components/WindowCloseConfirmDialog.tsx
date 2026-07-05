export type WindowCloseConfirmMode = "confirmClose" | "unsavedChanges";
export type WindowCloseConfirmAction = "close" | "reload";

interface WindowCloseConfirmDialogProps {
  open: boolean;
  mode: WindowCloseConfirmMode;
  action: WindowCloseConfirmAction;
  dirtyFileCount: number;
  closing: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

export function WindowCloseConfirmDialog({
  open,
  mode,
  action,
  dirtyFileCount,
  closing,
  onSave,
  onDiscard,
  onCancel,
}: WindowCloseConfirmDialogProps) {
  if (!open) {
    return null;
  }

  const tabLabel = dirtyFileCount === 1 ? "file tab" : "file tabs";
  const verb = dirtyFileCount === 1 ? "has" : "have";
  const isUnsavedChangesMode = mode === "unsavedChanges";
  const isReloadAction = action === "reload";
  const actionLabel = isReloadAction ? "Reload" : "Close";
  const actionVerb = isReloadAction ? "reloading" : "closing";
  const actionInProgressLabel = isReloadAction ? "Reloading…" : "Closing…";

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div className="db-panel m-auto w-[min(520px,92vw)] rounded-[28px] border p-6 shadow-[var(--db-shadow-strong)]">
        <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
          {isUnsavedChangesMode
            ? "Unsaved file tabs"
            : isReloadAction
              ? "Reload application"
              : "Close window"}
        </p>
        <h2 className="db-text-primary mt-2 font-display text-2xl">
          {actionLabel} DBadger?
        </h2>
        <p className="db-text-secondary mt-3 text-sm leading-6">
          {isUnsavedChangesMode
            ? `${dirtyFileCount} ${tabLabel} still ${verb} unsaved changes. Save them before ${actionVerb}, discard the changes, or cancel and stay in the workspace.`
            : dirtyFileCount > 0
              ? `${dirtyFileCount} ${tabLabel} still ${verb} unsaved changes and will be discarded when DBadger ${isReloadAction ? "reloads" : "closes"}.`
              : isReloadAction
                ? "Reload DBadger and keep the current workspace state saved for the next launch."
                : "Close the current DBadger window and keep the current workspace state saved for the next launch."}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="db-button-secondary"
            disabled={closing}
            onClick={onCancel}
          >
            Cancel
          </button>
          {isUnsavedChangesMode ? (
            <>
              <button
                type="button"
                className="db-button-danger"
                disabled={closing}
                onClick={onDiscard}
              >
                Discard
              </button>
              <button
                type="button"
                className="db-button-primary"
                disabled={closing}
                onClick={onSave}
              >
                {closing ? "Saving…" : "Save"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="db-button-primary"
              disabled={closing}
              onClick={onDiscard}
            >
              {closing ? actionInProgressLabel : actionLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
