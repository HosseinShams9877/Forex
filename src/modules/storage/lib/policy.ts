import { classifyKey, parseCourseKey } from "./keys";

/**
 * Egress policy — decides what `GET /api/files/[...key]` may do with a key
 * before any storage call is made (docs/07, "Egress").
 *
 * The route handler turns these into HTTP decisions; enrollment checks live in
 * the courses module (`isUserEnrolled`), invoked by the route for
 * `course-file` keys.
 */
export type EgressPolicy =
  | { kind: "not-found" }
  | { kind: "public-image" }
  | { kind: "public-video" }
  | { kind: "course-file"; courseId: string };

/**
 * `tmp/**` is never served (uploads await promotion by a module action), and
 * anything that is not a recognized scope is `not-found` — including traversal
 * attempts, which `classifyKey` already rejects.
 */
export function egressPolicy(key: string): EgressPolicy {
  const keyClass = classifyKey(key);
  if (keyClass === "public-image") return { kind: "public-image" };
  if (keyClass === "public-video") return { kind: "public-video" };
  if (keyClass === "course-file") {
    const parsed = parseCourseKey(key);
    if (parsed === null) return { kind: "not-found" };
    return { kind: "course-file", courseId: parsed.courseId };
  }
  return { kind: "not-found" };
}
