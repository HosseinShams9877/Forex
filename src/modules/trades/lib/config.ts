import { CandlestickChart } from "lucide-react";

import type { ContentSkinConfig } from "@/modules/content";

/**
 * The Trade Ideas pillar. Note the URL segment is "trades" while the content
 * enum value is "TRADE" — that asymmetry lives in `modules/content/lib/type-route-map`;
 * this module never spells a URL itself.
 */
export const moduleConfig: ContentSkinConfig = {
  type: "TRADE",
  segment: "trades",
  heading: "Trade Ideas",
  singular: "Trade idea",
  plural: "Trade ideas",
  description: "Actionable, annotated trade setups with entry, invalidation, and targets.",
  icon: CandlestickChart,
  accentClass: "text-trades",
};
