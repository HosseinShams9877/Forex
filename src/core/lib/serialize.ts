/**
 * BigInt-aware JSON helpers.
 *
 * JSON has no BigInt type, yet `CourseFile.sizeBytes` is a BigInt on purpose
 * (a bundled video course can exceed Int's 2 GB ceiling). Every JSON boundary
 * the type crosses — the storage meta sidecar, API payloads, client-component
 * props — must go through these helpers instead of raw JSON.stringify/parse,
 * otherwise the value silently degrades to a float.
 */

/** JSON.stringify replacer: BigInt → decimal string. */
export function bigIntReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

/** JSON.parse reviver: the listed keys are parsed back into BigInt. */
export function bigIntReviver(keys: readonly string[]) {
  return (key: string, value: unknown): unknown => {
    if (keys.includes(key) && typeof value === "string") return BigInt(value);
    return value;
  };
}

/** JSON.stringify that survives BigInt (as a string). */
export function stringifyJson(value: unknown): string {
  return JSON.stringify(value, bigIntReplacer);
}

/** JSON.parse that restores the listed keys as BigInt. */
export function parseJsonWithBigInt<T>(text: string, keys: readonly string[]): T {
  return JSON.parse(text, bigIntReviver(keys)) as T;
}
