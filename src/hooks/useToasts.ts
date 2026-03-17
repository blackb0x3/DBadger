import { useCallback, useState } from "react";
import type { AppToast } from "../types";

interface ToastPolicy {
  maxVisibleToasts: number;
}

export function useToasts() {
  const [toasts, setToasts] = useState<AppToast[]>([]);
  const [policy, setPolicy] = useState<ToastPolicy>({
    maxVisibleToasts: 5,
  });

  const pushToast = useCallback((toast: Omit<AppToast, "id">) => {
    setToasts((current) => [
      {
        id: crypto.randomUUID(),
        ...toast,
      },
      ...current,
    ].slice(0, policy.maxVisibleToasts));
  }, [policy.maxVisibleToasts]);

  const dismissToast = useCallback((toastId: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }, []);

  const configureToasts = useCallback((nextPolicy: ToastPolicy) => {
    setPolicy(nextPolicy);
    setToasts((current) => current.slice(0, nextPolicy.maxVisibleToasts));
  }, []);

  return { toasts, pushToast, dismissToast, configureToasts };
}
