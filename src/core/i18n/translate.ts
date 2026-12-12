import fa from "./fa.json";
import type { Locale } from "./shared";
import { intlLocale } from "./shared";

const messages: Readonly<Record<string, string>> = fa;

export function translate(locale: Locale, message: string): string {
  if (locale === "fa" && /^(?:Invalid input|Invalid option|Too big|Too small):/.test(message)) {
    return "مقدار واردشده معتبر نیست.";
  }
  return locale === "fa" && Object.hasOwn(messages, message) ? (messages[message] ?? message) : message;
}

export function translator(locale: Locale) {
  return Object.assign((message: string) => translate(locale, message), { locale, intl: intlLocale(locale) });
}
