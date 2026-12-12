"use client";

import { useTranslator } from "@/core/i18n/client";
import { useEffect } from "react";

import { Button } from "@/core/ui";

/**
 * Route-level error boundary. Next.js renders this for any uncaught error in a
 * nested route; `reset` re-renders the segment (retrying, not a full reload).
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslator();
  useEffect(() => {
    // In production this goes to your observability sink, not the console.
    if (process.env.NODE_ENV === "development") console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-[var(--container-narrow)] flex-col items-center gap-4 px-4 py-20 text-center">
      <h1 className="text-2xl font-bold text-foreground">{t("Something went wrong")}</h1>
      <p className="text-sm text-subtle">{t("An unexpected error occurred while rendering this page.")}{error.digest ? ` Reference ${error.digest}.` : ""}
      </p>
      <Button onClick={reset}>{t("Try again")}</Button>
    </div>
  );
}
