import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { env } from "@/core/config";
import { listPublicContentPaths } from "@/modules/content";
import { listPublicCoursePaths } from "@/modules/courses";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [posts, courses] = await Promise.all([listPublicContentPaths(), listPublicCoursePaths()]);
  const pages = ["/", "/about", "/analysis", "/news", "/blog", "/trades", "/courses"].map((path) => ({ path }));
  return [...pages, ...posts, ...courses].map(({ path, ...metadata }) => ({
    url: new URL(path, env.APP_URL).href, ...metadata,
  }));
}
