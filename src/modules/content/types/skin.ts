import type { LucideIcon } from "lucide-react";

import type { ContentType } from "@/core/db/generated/client";

/**
 * The shape of a "skin" module (`modules/analysis`, `modules/blog`,
 * `modules/trades`). The content engine owns every table, query and rule;
 * a skin contributes nothing but the pillar's voice — its name, its icon and
 * its token-based accent. Adding a fifth pillar means one new config file,
 * not a new copy of the engine.
 *
 * `accentClass` is a literal Tailwind utility string so the compiler keeps
 * the class in the build; the value itself references a token
 * (`text-analysis` → `--color-analysis`), never a hex code.
 */
export interface ContentSkinConfig {
  type: ContentType;
  /** URL segment — mirrors `segmentForType(type)`, stated once per skin. */
  segment: string;
  /** Listing heading, e.g. "Market Analysis". */
  heading: string;
  /** Singular / plural nouns for copy, e.g. "Trade idea" / "Trade ideas". */
  singular: string;
  plural: string;
  /** One-line pillar description (homepage card + listing metadata). */
  description: string;
  /** Pillar icon from lucide. */
  icon: LucideIcon;
  /** Token-based accent utility, e.g. "text-analysis". */
  accentClass: string;
}
