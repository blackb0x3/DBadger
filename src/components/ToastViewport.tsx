import { useEffect } from "react";

import type { AppToast } from "../types";

interface ToastViewportProps {
  toasts: AppToast[];
  onDismiss: (toastId: string) => void;
  defaultSuccessDurationMs: number;
  defaultErrorDurationMs: number;
}

export function ToastViewport({
  toasts,
  onDismiss,
  defaultSuccessDurationMs,
  defaultErrorDurationMs,
}: ToastViewportProps) {
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[70] flex w-[min(420px,calc(100vw-2rem))] flex-col gap-3">
      {toasts.map((toast) => (
        <ToastCard
          key={toast.id}
          toast={toast}
          onDismiss={onDismiss}
          defaultSuccessDurationMs={defaultSuccessDurationMs}
          defaultErrorDurationMs={defaultErrorDurationMs}
        />
      ))}
    </div>
  );
}

function ToastCard({
  toast,
  onDismiss,
  defaultSuccessDurationMs,
  defaultErrorDurationMs,
}: {
  toast: AppToast;
  onDismiss: (toastId: string) => void;
  defaultSuccessDurationMs: number;
  defaultErrorDurationMs: number;
}) {
  useEffect(() => {
    const durationMs =
      toast.durationMs ??
      (toast.tone === "error" ? defaultErrorDurationMs : defaultSuccessDurationMs);
    const timeoutId = window.setTimeout(() => {
      onDismiss(toast.id);
    }, durationMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [
    defaultErrorDurationMs,
    defaultSuccessDurationMs,
    onDismiss,
    toast.durationMs,
    toast.id,
    toast.tone,
  ]);

  return (
    <div
      className={`pointer-events-auto overflow-hidden rounded-[24px] border shadow-[var(--db-shadow-soft)] backdrop-blur ${
        toast.tone === "success"
          ? "db-toast-success"
          : toast.tone === "error"
            ? "db-toast-error"
            : "db-toast-info"
      }`}
    >
      <div className="flex items-start gap-4 px-4 py-4">
        <div
          className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
            toast.tone === "success"
              ? "bg-[color:var(--db-success)]"
              : toast.tone === "error"
                ? "bg-[color:var(--db-danger)]"
                : "bg-[color:var(--db-info)]"
          }`}
        />
        <div className="min-w-0 flex-1">
          <div className="db-text-primary text-sm font-semibold">{toast.title}</div>
          {toast.message ? (
            <p className="db-text-secondary mt-1 text-sm">{toast.message}</p>
          ) : null}
        </div>
        <button
          type="button"
          className="db-pill rounded-full px-2 py-1 text-xs transition"
          onClick={() => onDismiss(toast.id)}
        >
          Close
        </button>
      </div>
    </div>
  );
}
