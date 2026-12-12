import { LineChart } from "lucide-react";

import type { ContentSkinConfig } from "@/modules/content";

/**
 * The Market Analysis pillar: the single source of its name, icon and accent.
 * The engine under `/analysis` is the shared content module — this file holds
 * nothing but the voice of the pillar.
 */
export const moduleConfig: ContentSkinConfig = {
  type: "ANALYSIS",
  segment: "analysis",
  heading: "Market Analysis",
  singular: "Analysis",
  plural: "Analyses",
  description: "Daily breakdowns of major pairs, macro drivers, and key technical levels.",
  icon: LineChart,
  accentClass: "text-analysis",
};
