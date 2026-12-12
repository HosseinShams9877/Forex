import { Newspaper } from "lucide-react";

import type { ContentSkinConfig } from "@/modules/content";

/**
 * The Blog pillar: strategy notes, risk management and trading psychology.
 * Same engine, different voice — see `modules/content`.
 */
export const moduleConfig: ContentSkinConfig = {
  type: "BLOG",
  segment: "blog",
  heading: "Blog",
  singular: "Article",
  plural: "Articles",
  description: "Strategy notes, risk management, and psychology for consistent trading.",
  icon: Newspaper,
  accentClass: "text-blog",
};
