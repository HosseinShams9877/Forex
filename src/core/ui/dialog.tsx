"use client";

import { useTranslator } from "@/core/i18n/client";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { cn } from "@/core/lib/cn";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  /** Footer slot — usually actions. */
  footer?: React.ReactNode;
  className?: string;
}

/**
 * Accessible modal: Escape closes, focus starts on the panel and returns to the
 * trigger on close, body scroll is locked while open. No ARIA-library
 * dependency on purpose — the interaction surface is small enough to own.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: DialogProps) {
  const t = useTranslator();
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  // Close on Escape + lock scroll while open.
  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      returnFocusRef.current?.focus();
    };
  }, [open, onOpenChange]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[1400] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t("Close dialog")}
        className="absolute inset-0 cursor-default bg-black/50"
        onClick={() => onOpenChange(false)}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        tabIndex={-1}
        className={cn(
          "relative flex max-h-full w-full max-w-lg flex-col gap-4 rounded-lg border border-border bg-surface p-6 shadow-lg outline-none",
          className,
        )}
      >
        <button
          type="button"
          aria-label={t("Close")}
          className="absolute right-4 top-4 rounded-md p-1 text-subtle hover:bg-surface-muted hover:text-foreground"
          onClick={() => onOpenChange(false)}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        <div className="flex flex-col gap-1 pe-8">
          <h2 id="dialog-title" className="text-lg font-semibold text-foreground">
            {title}
          </h2>
          {description ? <p className="text-sm text-subtle">{description}</p> : null}
        </div>
        <div className="flex flex-1 flex-col overflow-y-auto text-sm text-foreground">{children}</div>
        {footer ? <div className="flex justify-end gap-2">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
