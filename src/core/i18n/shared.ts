export const LOCALE_COOKIE = "fx_locale";
export type Locale = "fa" | "en";

export function resolveLocale(value: string | undefined): Locale {
  return value === "en" ? "en" : "fa";
}

export const intlLocale = (locale: Locale) => locale === "fa" ? "fa-IR" : "en-US";
