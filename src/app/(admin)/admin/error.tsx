"use client";

import { useTranslator } from "@/core/i18n/client";
import { Button } from "@/core/ui";

export default function AdminError({ reset }: { reset: () => void }) {
  const t = useTranslator();
  return (
    <section className="space-y-3">
      <h1 className="text-xl font-semibold">{t("This page could not be loaded")}</h1>
      <Button type="button" onClick={reset}>{t("Try again")}</Button>
    </section>
  );
}
