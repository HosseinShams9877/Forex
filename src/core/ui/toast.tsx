"use client";

import { useTranslator } from "@/core/i18n/client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/core/lib/cn";

export type ToastTone = "info" | "success" | "warning" | "danger";

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Override the default 5s auto-dismiss. `false` keeps it until dismissed. */
  duration?: number | false;
}

export interface Toast extends Required<Omit<ToastInput, "description" | "duration">> {
  id: string;
  description?: string;
  duration: number | false;
}

interface ToastContextValue {
  toast: (input: ToastInput) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_CONFIG: Record<ToastTone, { icon: LucideIcon; ring: string }> = {
  info: { icon: Info, ring: "text-info" },
  success: { icon: CheckCircle2, ring: "text-success" },
  warning: { icon: AlertTriangle, ring: "text-warning" },
  danger: { icon: XCircle, ring: "text-danger" },
};

const DEFAULT_DURATION_MS = 5_000;

export function ToasterProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslator();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      const id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      setToasts((current) => [...current, { id, tone: "info", duration: DEFAULT_DURATION_MS, ...input }]);
    },
    [],
  );

  // Schedule auto-dismiss per toast (kept out of render cycle deliberately).
  useEffect(() => {
    const active = timers.current;
    for (const toast of toasts) {
      if (toast.duration === false) continue;
      if (active.has(toast.id)) continue;
      active.set(toast.id, setTimeout(() => dismiss(toast.id), toast.duration));
    }
    return () => {
      for (const [id, timer] of active) {
        if (!toasts.some((toast) => toast.id === id)) {
          clearTimeout(timer);
          active.delete(id);
        }
      }
    };
  }, [toasts, dismiss]);

  // Cleanup on unmount.
  useEffect(() => {
    const snapshot = timers.current;
    return () => {
      for (const timer of snapshot.values()) clearTimeout(timer);
      snapshot.clear();
    };
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[1500] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => {
          const config = TONE_CONFIG[toast.tone];
          const Icon = config.icon;
          return (
            <div
              key={toast.id}
              role="status"
              className={cn(
                "pointer-events-auto flex items-start gap-3 rounded-lg border border-border bg-surface p-4 shadow-lg",
              )}
            >
              <Icon className={cn("mt-0.5 size-5 shrink-0", config.ring)} aria-hidden="true" />
              <div className="flex flex-1 flex-col gap-0.5">
                <p className="text-sm font-medium text-foreground">{toast.title}</p>
                {toast.description ? (
                  <p className="text-xs text-subtle">{toast.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label={t("Dismiss notification")}
                className="rounded-md p-1 text-subtle hover:bg-surface-muted hover:text-foreground"
                onClick={() => dismiss(toast.id)}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within <ToasterProvider>.");
  return context;
}
