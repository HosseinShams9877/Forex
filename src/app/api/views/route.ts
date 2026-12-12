import { incrementViewSchema, registerView } from "@/modules/content";
import { isSameOriginPost } from "@/core/lib/origin-check";

/**
 * View counter endpoint. One responsibility: accept a post id, hand it to the
 * content engine's `registerView`, return the resulting count.
 *
 * All policy lives in the module — the origin guard is the app-layer concern
 * that stays here because it is about HTTP, not about content.
 */

export async function POST(request: Request): Promise<Response> {
  // Cross-site POSTs are not our beacon: browsers always send `Origin` on a
  // cross-origin fetch, so a mismatch means this is not our page calling.
  if (!(await isSameOriginPost())) {
    return new Response("Forbidden", { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const parsed = incrementViewSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  // Drafts, unknown ids and already-counted clients return `counted: false`;
  // the beacon shows nothing either way, so this is always a 200.
  const result = await registerView(parsed.data.postId);
  return Response.json(result);
}
