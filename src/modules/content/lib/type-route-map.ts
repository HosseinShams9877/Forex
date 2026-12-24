import type { ContentType } from "@/core/db/generated/client";

/**
 * The content domain uses a single `Post`/`Section` table pair discriminated by
 * `ContentType`, but the URL space spells the TRADE type as "trades" while the
 * enum value is `TRADE`. Every route translation goes through this file, so
 * there is exactly one place where that asymmetry lives.
 */

export const CONTENT_ROUTE_SEGMENTS: Record<ContentType, string> = {
  ANALYSIS: "analysis",
  BLOG: "blog",
  TRADE: "trades",
  NEWS: "news",
};

const SEGMENT_TO_TYPE = new Map<string, ContentType>(
  (Object.entries(CONTENT_ROUTE_SEGMENTS) as Array<[ContentType, string]>).map(
    ([type, segment]) => [segment, type],
  ),
);

/** URL segment for a content type — `/trades`, `/blog`, `/analysis`. */
export function segmentForType(type: ContentType): string {
  return CONTENT_ROUTE_SEGMENTS[type];
}

/** Inverse of `segmentForType`; unknown segments resolve to `undefined`. */
export function typeForSegment(segment: string): ContentType | undefined {
  return SEGMENT_TO_TYPE.get(segment);
}
