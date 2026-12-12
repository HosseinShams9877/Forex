import type { MetadataRoute } from "next";
import { publicConfig } from "@/core/config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: publicConfig.appName,
    short_name: publicConfig.appName,
    description: "Forex market analysis and trading courses.",
    start_url: "/",
    display: "browser",
    icons: [{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }],
  };
}
