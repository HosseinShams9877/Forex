export function serializeStructuredData(data: object) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
