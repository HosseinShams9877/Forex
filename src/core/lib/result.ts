/**
 * The standard return shape of every Server Action / mutating route handler.
 * Actions never throw into a form: failures are values, so UIs can render
 * field-level errors without try/catch soup.
 */

import type { ZodError } from "zod";

export type ActionResult<TData = void> =
  | { ok: true; data: TData }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export function ok<TData>(data: TData): ActionResult<TData> {
  return { ok: true, data };
}

export function fail(
  error: string,
  fieldErrors?: Record<string, string[]>,
): ActionResult<never> {
  return { ok: false, error, fieldErrors };
}

/** Human-readable message from a Zod error, for the form-agnostic case. */
export function zodErrorSummary(fieldErrors: Record<string, string[]>): string {
  const first = Object.values(fieldErrors)[0]?.[0];
  return first ?? "Please check the highlighted fields.";
}

/**
 * Collapses a ZodError into `{ fieldPath: [messages] }`, keyed like the forms
 * name their inputs (`"email"`, nested with dotted paths, `"form"` for issues
 * with no path).
 */
export function zodFieldErrors(error: ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const path = issue.path.length > 0 ? issue.path.join(".") : "form";
    if (!fieldErrors[path]) fieldErrors[path] = [];
    fieldErrors[path].push(issue.message);
  }
  return fieldErrors;
}

/** Typed accessor for form fields: narrows the ok-variant away. */
export function fieldError(
  state: ActionResult<unknown> | undefined,
  field: string,
): string | undefined {
  if (!state || state.ok) return undefined;
  return state.fieldErrors?.[field]?.[0];
}
