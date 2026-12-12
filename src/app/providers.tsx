"use client";

import { ReactQueryProvider, ThemeProvider } from "@/core/providers";
import { ToasterProvider } from "@/core/ui";
import { LocaleProvider } from "@/core/i18n/client";
import type { Locale } from "@/core/i18n/shared";

/**
 * Client-side provider composition. The root layout renders this directly so
 * every route gets theming, toasts and React Query without repeating setup.
 */
export function Providers({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  return (
    <LocaleProvider locale={locale}>
      <ThemeProvider>
        <ReactQueryProvider>
          <ToasterProvider>{children}</ToasterProvider>
        </ReactQueryProvider>
      </ThemeProvider>
    </LocaleProvider>
  );
}
