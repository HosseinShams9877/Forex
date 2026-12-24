import type { MetadataRoute } from "next";
import { env } from "@/core/config";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/analyst", "/api", "/login", "/register"] },
    sitemap: new URL("/sitemap.xml", env.APP_URL).href,
  };
}
