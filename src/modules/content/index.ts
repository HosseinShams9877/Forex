/**
 * The public surface of the content engine.
 *
 * Everything cross-module consumers (the `src/app` routes, the admin module,
 * the homepage) need is re-exported here; internal files (`server/services`,
 * `lib/viewmodels`, …) are not importable outside this module by the ESLint
 * boundary rules added in this phase.
 */

export { ContentListPage, ContentPostPage, postJsonLd, listPageMetadata, postPageMetadata } from "./components/pages";
export { PostList } from "./components/post-list";
export { PostCard } from "./components/post-card";
export { SectionChips } from "./components/section-chips";
export { MarkdownRenderer } from "./components/markdown-renderer";
export { CommentSection } from "./components/comment-section";

export {
  listSections,
  listPublicContentPaths,
  listPosts,
  listLatest,
  listPopular,
  getPost,
  getPostById,
  listComments,
  /** Proxy-side existence guards (see `src/proxy.ts`). */
  sectionExistsForType,
  publishedPostExists,
  PAGE_SIZE,
} from "./server/queries";

export {
  createPostAction,
  updatePostAction,
  publishPostAction,
  unpublishPostAction,
  deletePostAction,
  createSectionAction,
  updateSectionAction,
  deleteSectionAction,
  createCommentAction,
  deleteCommentAction,
  type CommentFormState,
} from "./server/actions";

export {
  AUDIT_ACTIONS,
  writeAudit,
  type AuditAction,
} from "./server/audit";
export { registerView, VIEW_COOKIE_NAME } from "./server/views";

export { segmentForType, typeForSegment, CONTENT_ROUTE_SEGMENTS } from "./lib/type-route-map";
export { listPostsQuerySchema, incrementViewSchema, type ListPostsQuery } from "./lib/schemas";

export type {
  SectionVM,
  PostListItemVM,
  PostDetailVM,
  CommentVM,
  ContentListPageVM,
  PostPageVM,
  ViewCountResult,
} from "./types/domain";
export type { ContentSkinConfig } from "./types/skin";
export { AdminPostList, AdminPostEditor, AdminSections, AdminComments } from "./components/admin-content";
export { getEditorialMetrics, listUserEditorialComments } from "./server/admin-queries";
export { MyComments } from "./components/my-comments";
export { countMyComments } from "./server/my-comments";
