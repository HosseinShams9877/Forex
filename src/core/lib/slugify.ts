/** Slugify with Unicode normalization (accent-insensitive) + collision retry in the caller. */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip diacritics
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-") // non-alphanumeric runs → single dash
    .replace(/^-+|-+$/g, "") // trim leading/trailing dashes
    .slice(0, 80);
}

/** Suggest a unique slug by appending -2, -3, … until `isAvailable` passes. */
export async function uniqueSlug(
  base: string,
  isAvailable: (slug: string) => Promise<boolean>,
): Promise<string> {
  const root = slugify(base) || "post";
  if (await isAvailable(root)) return root;
  for (let i = 2; i < 100; i++) {
    const candidate = `${root}-${i}`;
    if (await isAvailable(candidate)) return candidate;
  }
  // Deterministic fallback; collision beyond 100 is a data problem, not a UX one.
  return `${root}-${Date.now().toString(36)}`;
}
