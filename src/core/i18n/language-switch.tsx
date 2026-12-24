"use client";

import { usePathname } from "next/navigation";
import { useLocale } from "./client";

export function LanguageSwitch() {
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <form action="/api/locale" method="post" onSubmit={(event) => {
      const input = event.currentTarget.elements.namedItem("next");
      if (input instanceof HTMLInputElement) input.value = window.location.pathname + window.location.search + window.location.hash;
    }}>
      <input type="hidden" name="next" value={pathname} />
      <button type="submit" name="locale" value={locale === "fa" ? "en" : "fa"}
        lang={locale === "fa" ? "en" : "fa"}
        className="whitespace-nowrap rounded-md border border-border px-1.5 py-1 text-xs text-link sm:px-2 sm:text-sm hover:bg-surface-muted">
        {locale === "fa" ? "English" : "فارسی"}
      </button>
    </form>
  );
}
