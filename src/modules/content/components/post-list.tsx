import { getTranslator } from "@/core/i18n/server";
import { EmptyState } from "@/core/ui/empty-state";
import { Pagination } from "@/core/ui/pagination";
import { PostCard } from "./post-card";
import { SectionChips } from "./section-chips";
import { segmentForType } from "../lib/type-route-map";
import type { ContentListPageVM } from "../types/domain";

/**
 * A public content listing (`/analysis`, `/trades`, `/blog` and their
 * section-scoped variants). Server-rendered, paginated, zero client JS.
 */

export interface PostListProps {
  model: ContentListPageVM;
  /** Title shown above the grid, e.g. "Market Analysis". Provided by the skin. */
  heading: string;
}

export async function PostList({ model, heading }: PostListProps) {
  const t = await getTranslator();
  const basePath = `/${segmentForType(model.type)}`;

  return (
    <div className="w-full px-4 py-10">
      <header className="mb-6 flex flex-col gap-2 rounded-2xl border border-border bg-gradient-to-b from-surface-muted to-surface px-5 py-6 sm:px-8 sm:py-8">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{heading}</h1>
        <p className="text-muted">
          {model.activeSectionSlug
            ? model.sections.find((s) => s.slug === model.activeSectionSlug)?.name ?? t("Section")
            : t("All posts")}
        </p>
      </header>

      <SectionChips
        type={model.type}
        sections={model.sections}
        activeSlug={model.activeSectionSlug}
        className="mb-8"
      />

      {model.posts.length === 0 ? (
        <EmptyState
          title={t("Nothing published here yet")}
          description={t("New articles in this section appear here as soon as they are published.")}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {model.posts.map((post) => (
            <PostCard key={post.id} post={post} heading="h2" />
          ))}
        </div>
      )}

      <Pagination
        basePath={basePath}
        page={model.page}
        totalPages={model.totalPages}
        params={model.activeSectionSlug ? { section: model.activeSectionSlug } : undefined}
        className="mt-10"
      />
    </div>
  );
}
