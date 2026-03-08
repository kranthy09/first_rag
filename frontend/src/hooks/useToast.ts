import { useCallback, useState } from "react";

export interface ToastItem {
  id: number;
  message: string;
  type: "success" | "error";
}

let seq = 0;

export function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback(
    (message: string, type: "success" | "error") => {
      const id = ++seq;
      setToasts((t) => [...t, { id, message, type }]);
    },
    []
  );

  const removeToast = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  return { toasts, addToast, removeToast };
}
