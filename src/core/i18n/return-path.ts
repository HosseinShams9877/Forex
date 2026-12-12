export function safeLocalPath(value: unknown) {
  if (typeof value !== "string" || value.length > 2048 || !/^\/(?!\/)[^\\\u0000-\u001f\u007f]*$/u.test(value)) return null;
  const url = new URL(value, "https://local.invalid");
  if (url.origin !== "https://local.invalid" || url.pathname.startsWith("//")) return null;
  return url.pathname + url.search + url.hash;
}
