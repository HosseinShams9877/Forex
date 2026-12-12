import type { ContentType, PostStatus } from "@/core/db/generated/client";

/**
 * View models for the content engine.
 *
 * The client bundle must never see ids that are not URL-visible, emails, or
 * role flags it does not need. Everything a component renders is prepared
 * here on the server — including the `canDelete` permission flags on
 * comments, so the comment tree is a single render with no client-side
 * authorization guessing.
 */

export interface SectionVM {
  id: string;
  type: ContentType;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  /** Post count in this section for the list-page chips. */
  postCount: number;
}

export interface PostListItemVM {
  id: string;
  type: ContentType;
  title: string;
  slug: string;
  excerpt: string | null;
  coverImage: string | null;
  authorName: string;
  sectionName: string;
  sectionSlug: string;
  status: PostStatus;
  views: number;
  commentCount: number;
  publishedAt: string | null; // ISO
  readingMinutes: number;
}

export interface PostDetailVM {
  id: string;
  type: ContentType;
  title: string;
  slug: string;
  excerpt: string | null;
  coverImage: string | null;
  videoUrl: string | null;
  contentLocale: "fa" | "en";
  content: string; // raw markdown — rendered by the hardened renderer
  authorName: string;
  authorId: string;
  sectionName: string;
  sectionSlug: string;
  status: PostStatus;
  views: number;
  commentCount: number;
  publishedAt: string | null; // ISO
  updatedAt: string; // ISO — feeds the optimistic-concurrency guard in the editor
}

export interface CommentVM {
  id: string;
  body: string; // raw text — escaped at render
  authorName: string;
  authorId: string;
  /** Computed server-side: author OR moderator. */
  canDelete: boolean;
  isOwn: boolean;
  createdAt: string; // ISO
  replies: CommentVM[];
}

export interface ContentListPageVM {
  type: ContentType;
  posts: PostListItemVM[];
  sections: SectionVM[];
  activeSectionSlug: string | null;
  page: number;
  totalPages: number;
}

export interface PostPageVM {
  post: PostDetailVM;
  comments: CommentVM[];
}

/** Public by design — the whole point of the view counter. */
export interface ViewCountResult {
  counted: boolean;
  views: number;
}
