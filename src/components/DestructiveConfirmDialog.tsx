import { useEffect, useId } from "react";

interface DestructiveConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  confirmingLabel?: string;
  confirming?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DestructiveConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Remove",
  confirmingLabel = "Removing...",
  confirming = false,
  onConfirm,
  onCancel,
}: DestructiveConfirmDialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open || confirming) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [confirming, onCancel, open]);

  if (!open) {
    return null;
  }

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[color:var(--db-overlay-bg)] p-3">
      <div
        className="db-panel w-full max-w-sm rounded-lg border border-[color:var(--db-border-strong)] p-4 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h3
          id={titleId}
          className="db-text-primary text-sm font-semibold"
        >
          {title}
        </h3>
        <p className="db-text-secondary mt-3 text-sm leading-6">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="db-button-secondary"
            disabled={confirming}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="db-button-danger"
            disabled={confirming}
            onClick={onConfirm}
          >
            {confirming ? confirmingLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
