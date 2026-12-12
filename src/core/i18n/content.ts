import type { Locale } from "./shared";

export function localized<T extends string | null>(locale: Locale, primary: T, persian: string | null | undefined): T | string {
  return locale === "fa" && persian ? persian : primary;
}
