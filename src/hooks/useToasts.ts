import { useCallback, useState } from "react";
import type { AppToast } from "../types";

export function useToasts() {
  const [toasts, setToasts] = useState<AppToast[]>([]);

  const pushToast = useCallback((toast: Omit<AppToast, "id">) => {
    setToasts((current) => [
      {
        id: crypto.randomUUID(),
        ...toast,
      },
      ...current,
    ].slice(0, 5));
  }, []);

  const dismissToast = useCallback((toastId: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }, []);

  return { toasts, pushToast, dismissToast };
}
