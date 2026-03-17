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
      className={`pointer-events-auto overflow-hidden rounded-[24px] border shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur ${
        toast.tone === "success"
          ? "border-emerald-400/30 bg-emerald-500/12"
          : toast.tone === "error"
            ? "border-rose-400/35 bg-rose-500/12"
            : "border-sky-400/30 bg-slate-950/92"
      }`}
    >
      <div className="flex items-start gap-4 px-4 py-4">
        <div
          className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
            toast.tone === "success"
              ? "bg-emerald-300"
              : toast.tone === "error"
                ? "bg-rose-300"
                : "bg-sky-300"
          }`}
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-50">{toast.title}</div>
          {toast.message ? (
            <p className="mt-1 text-sm text-slate-300">{toast.message}</p>
          ) : null}
        </div>
        <button
          type="button"
          className="rounded-full border border-slate-700/80 px-2 py-1 text-xs text-slate-400 transition hover:border-slate-500 hover:text-white"
          onClick={() => onDismiss(toast.id)}
        >
          Close
        </button>
      </div>
    </div>
  );
}
