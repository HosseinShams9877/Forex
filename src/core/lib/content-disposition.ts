/**
 * `Content-Disposition` header builder for served files (docs/07).
 *
 * HTTP headers cannot carry arbitrary bytes: a CR/LF or a quote in a
 * filename is a header-injection vector, and non-ASCII bytes are not
 * printable in an HTTP header at all. The header therefore always carries
 * both spellings: a quoted ASCII-only fallback (`filename="…"`) and the
 * RFC 5987 UTF-8 form (`filename*=UTF-8''…`) that browsers prefer.
 */
const MAX_FILENAME_CHARS = 120;

export function attachmentDisposition(filename: string): string {
  const ascii = filename
    .normalize("NFKD")
    // ASCII printables only — anything else (control chars, quotes,
    // backslashes, non-ASCII) structurally cannot reach the header.
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/["\\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FILENAME_CHARS);

  const fallback = ascii.length > 0 ? ascii : "download";
  const urlSafe = encodeURIComponent(filename.slice(0, MAX_FILENAME_CHARS));
  return `attachment; filename="${fallback}"; filename*=UTF-8''${urlSafe}`;
}

/** Public media is displayed in pages, so it is `inline`, never a download. */
export function inlineDisposition(filename: string): string {
  const ascii = filename
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/["\\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FILENAME_CHARS);
  const fallback = ascii.length > 0 ? ascii : "file";
  const urlSafe = encodeURIComponent(filename.slice(0, MAX_FILENAME_CHARS));
  return `inline; filename="${fallback}"; filename*=UTF-8''${urlSafe}`;
}
