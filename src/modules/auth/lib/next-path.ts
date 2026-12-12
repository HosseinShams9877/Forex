import { z } from "zod";

const internalPath = z.string().max(4600).regex(/^\/(?![\/\\])[^\\\u0000-\u001f\u007f]*$/u);

export function safeNextPath(value: unknown) {
  const parsed = internalPath.safeParse(value);
  if (!parsed.success) return undefined;
  const base = "https://local.invalid";
  const url = new URL(parsed.data, base);
  const path = url.pathname + url.search + url.hash;
  if (url.origin !== base || url.pathname.startsWith("//")) return undefined;
  return path;
}
