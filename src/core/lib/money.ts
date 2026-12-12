/**
 * Money helpers. Money is ALWAYS integer minor units + ISO 4217 currency.
 * No float arithmetic anywhere in the platform; formatting is the only
 * place a decimal is ever produced.
 */

export interface Money {
  /** Amount in the smallest currency unit (e.g. cents). */
  amount: number;
  /** ISO 4217 currency code, e.g. "USD", "EUR", "IRR". */
  currency: string;
}

/** Locale used for formatting — one place to change for i18n later. */
const DEFAULT_LOCALE = "en-US";

export function formatMoney(money: Money, locale: string = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: money.currency,
    currencyDisplay: money.currency === "IRR" ? "code" : "symbol",
    minimumFractionDigits: currencyFractionDigits(money.currency),
    maximumFractionDigits: currencyFractionDigits(money.currency),
  }).format(money.amount / currencyFactor(money.currency));
}

/**
 * Zero-decimal currencies (JPY, and effectively IRR given its magnitude) must
 * not be divided by 100 when displayed.
 */
export function currencyFactor(currency: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 1 : 100;
}

export function currencyFractionDigits(currency: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
}

/** Safe minor-units parse from a user-facing decimal string (admin price input). */
export function parseMoneyAmount(input: string, currency: string): number | null {
  const value = Number(input.replace(/[, ]/g, ""));
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * currencyFactor(currency));
}

const ZERO_DECIMAL_CURRENCIES = new Set(["JPY", "KRW", "IRR", "VND", "CLP"]);
