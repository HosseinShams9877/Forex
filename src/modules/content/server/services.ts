import { getSession } from "@/core/auth";
import { AuthorizationError, can } from "@/core/auth/permissions";
import { prisma } from "@/core/db/prisma";
import { UserFacingError } from "@/core/lib/user-error";
import { uniqueSlug } from "@/core/lib/slugify";
import type { ContentType } from "@/core/db/generated/client";
import type {
  CreateCommentInput,
  CreatePostInput,
  CreateSectionInput,
  UpdatePostInput,
  UpdateSectionInput,
} from "../lib/schemas";
import { AUDIT_ACTIONS, writeAudit } from "./audit";
import { canAuthorContent, editorialStatuses } from "../lib/editorial-access";

/**
 * Mutating content operations. Layering rule (docs/04): permission checks
 * live HERE, not in actions or pages, so no second caller can bypass them.
 *
 * These functions throw `AuthorizationError` (401/403 semantics) and are
 * therefore safe to call from both server actions and route handlers; the
 * actions translate the throw into a `fail(...)` value for forms.
 */

/** Post titles must be uniquified per content type, not per section. */
async function claimPostSlug(type: ContentType, title: string): Promise<string> {
  return uniqueSlug(title, async (slug) => {
    const existing = await prisma.post.findUnique({
      where: { type_slug: { type, slug } },
      select: { id: true },
    });
    return existing === null;
  });
}

/** Any signed-in user may comment — `comment.write` is PRIVILEGE.USER. */
export async function assertCanComment() {
  const session = await getSession();
  if (!session) throw new AuthorizationError("Sign in to join the discussion.", 401);
  if (!can({ role: session.user.role }, "comment.write")) {
    throw new AuthorizationError("Your account is not allowed to comment.", 403);
  }
  return session;
}

/** Content authoring / editing is the editor bar. */
async function assertCanEditContent() {
  const session = await getSession();
  if (!session) throw new AuthorizationError("Sign in to manage content.", 401);
  if (!can(session.user, "content.author")) {
    throw new AuthorizationError("Editor access required to manage content.", 403);
  }
  return session;
}

function assertPostAccess(user: { id: string; role: import("@/core/auth").Role }, type: ContentType, authorId = user.id) {
  if (!canAuthorContent(user, type) || (user.role === "ANALYST" && authorId !== user.id)) {
    throw new AuthorizationError("You cannot manage this post.", 403);
  }
}

/** Section management is an editor task (docs/03 route map marks it [editor]). */
export async function assertCanManageSections() {
  const session = await getSession();
  if (!session) throw new AuthorizationError("Sign in to manage sections.", 401);
  if (!can({ role: session.user.role }, "content.publish")) {
    throw new AuthorizationError("Editor access required to manage sections.", 403);
  }
  return session;
}

export async function createPost(input: CreatePostInput) {
  const session = await assertCanEditContent();
  assertPostAccess(session.user, input.type);
  if (!editorialStatuses(session.user.role, input.type).includes(input.status)) {
    throw new UserFacingError("This publication status is not available.");
  }
  const section = await prisma.section.findUnique({ where: { id: input.sectionId } });
  if (!section || section.type !== input.type) {
    throw new UserFacingError("Section does not belong to this content type.");
  }

  const post = await prisma.post.create({
    data: {
      type: input.type,
      sectionId: input.sectionId,
      authorId: session.user.id,
      title: input.title,
      slug: await claimPostSlug(input.type, input.title),
      excerpt: input.excerpt,
      content: input.content,
      titleFa: input.titleFa, excerptFa: input.excerptFa, contentFa: input.contentFa,
      coverImage: input.coverImage,
      videoUrl: input.videoUrl,
      status: input.status,
      publishedAt: input.status === "PUBLISHED" ? new Date() : null,
    },
  });

  await writeAudit(post.status === "IN_REVIEW" ? AUDIT_ACTIONS.newsSubmit : AUDIT_ACTIONS.postCreate,
    "Post", post.id, { actorId: session.user.id }, { title: post.title, status: post.status });
  return post;
}

export async function updatePost(input: UpdatePostInput) {
  const session = await assertCanEditContent();
  const post = await prisma.post.findUnique({ where: { id: input.postId } });
  if (!post) throw new UserFacingError("Post not found.");
  assertPostAccess(session.user, post.type, post.authorId);
  if (!editorialStatuses(session.user.role, post.type, post.status).includes(input.status)) {
    throw new UserFacingError("This publication status is not available.");
  }
  if (post.updatedAt.getTime() !== input.expectedUpdatedAt.getTime()) {
    throw new UserFacingError(
      "This post was edited by someone else. Reload and apply your changes again.",
    );
  }
  if (post.type !== input.type || post.sectionId !== input.sectionId) {
    throw new UserFacingError("Post type and section cannot be changed after creation.");
  }

  const goingLive = post.status !== "PUBLISHED" && input.status === "PUBLISHED";
  const action = post.type === "NEWS" && input.status !== post.status
    ? input.status === "PUBLISHED" ? AUDIT_ACTIONS.newsApprove
      : input.status === "IN_REVIEW" ? AUDIT_ACTIONS.newsSubmit : AUDIT_ACTIONS.newsReturn
    : goingLive ? AUDIT_ACTIONS.postPublish : AUDIT_ACTIONS.postUpdate;

  const updated = await prisma.post.update({
    where: { id: input.postId, updatedAt: input.expectedUpdatedAt },
    data: {
      title: input.title,
      excerpt: input.excerpt,
      content: input.content,
      titleFa: input.titleFa, excerptFa: input.excerptFa, contentFa: input.contentFa,
      coverImage: input.coverImage,
      videoUrl: input.videoUrl,
      status: input.status,
      // Publishing stamps the publish date once; an unpublish→republish keeps
      // the original date so a post does not jump to the top on re-review.
      ...(goingLive && !post.publishedAt ? { publishedAt: new Date() } : {}),
    },
  });

  await writeAudit(
    action,
    "Post",
    updated.id,
    { actorId: session.user.id },
    { title: updated.title, status: updated.status },
  );
  return updated;
}

export async function setPostPublished(postId: string, publish: boolean) {
  const session = await assertCanEditContent();
  const post = await prisma.post.findUnique({ where: { id: postId } });
  if (!post) throw new UserFacingError("Post not found.");
  assertPostAccess(session.user, post.type, post.authorId);
  if (post.type === "NEWS") throw new UserFacingError("Review news from its editor.");
  if (post.status === (publish ? "PUBLISHED" : "DRAFT")) return post; // idempotent

  const updated = await prisma.post.update({
    where: { id: postId, updatedAt: post.updatedAt },
    data: {
      status: publish ? "PUBLISHED" : "DRAFT",
      ...(publish && post.status === "DRAFT" ? { publishedAt: new Date() } : {}),
    },
  });

  await writeAudit(
    publish ? AUDIT_ACTIONS.postPublish : AUDIT_ACTIONS.postUnpublish,
    "Post",
    postId,
    { actorId: session.user.id },
    { title: post.title },
  );
  return updated;
}

/**
 * Drafts can always be deleted. A published post may be deleted only when it
 * has no comments — once readers have discussed it, the discussion is part of
 * the record and the owner must unpublish instead (unpublishing keeps the
 * post and its comments out of public URLs without erasing them).
 */
export async function deletePost(postId: string) {
  const session = await assertCanEditContent();
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, status: true, title: true, type: true, authorId: true, updatedAt: true, _count: { select: { comments: true } } },
  });
  if (!post) throw new UserFacingError("Post not found.");
  assertPostAccess(session.user, post.type, post.authorId);
  if (post.type === "NEWS" && post.status !== "DRAFT") throw new UserFacingError("Return the news item to draft before deleting it.");
  if (post.status === "PUBLISHED" && post._count.comments > 0) {
    throw new UserFacingError("Unpublish this post before deleting it — its comments must be preserved.");
  }

  await prisma.post.delete({ where: { id: postId, updatedAt: post.updatedAt } });
  await writeAudit(AUDIT_ACTIONS.postDelete, "Post", postId, { actorId: session.user.id }, { title: post.title });
}

export async function createSection(input: CreateSectionInput) {
  const session = await assertCanManageSections();
  assertPostAccess(session.user, input.type);
  // Section slugs are immutable after creation (see updateSection) — the
  // uniqueness scope is (type, slug), so the claim must respect it.
  const slug = await uniqueSlug(input.name, async (candidate) => {
    const existing = await prisma.section.findUnique({
      where: { type_slug: { type: input.type, slug: candidate } },
      select: { id: true },
    });
    return existing === null;
  });

  const section = await prisma.section.create({
    data: {
      type: input.type,
      name: input.name,
      slug,
      description: input.description,
      nameFa: input.nameFa, descriptionFa: input.descriptionFa,
      sortOrder: input.sortOrder,
    },
  });
  await writeAudit(AUDIT_ACTIONS.sectionCreate, "Section", section.id, { actorId: session.user.id }, { name: section.name });
  return section;
}

export async function updateSection(input: UpdateSectionInput) {
  const session = await assertCanManageSections();
  const section = await prisma.section.findUnique({ where: { id: input.sectionId } });
  if (!section) throw new UserFacingError("Section not found.");
  assertPostAccess(session.user, section.type);

  const updated = await prisma.section.update({
    where: { id: input.sectionId },
    // `slug` is deliberately NOT updatable: renaming a section would break
    // every published `/section/post` URL under it.
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      nameFa: input.nameFa, descriptionFa: input.descriptionFa,
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
  });
  await writeAudit(AUDIT_ACTIONS.sectionUpdate, "Section", section.id, { actorId: session.user.id }, { name: updated.name });
  return updated;
}

/** A section with posts is structural — removal would orphan the posts. */
export async function deleteSection(sectionId: string) {
  const session = await assertCanManageSections();
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    select: { id: true, name: true, type: true, slug: true, _count: { select: { posts: true } } },
  });
  if (!section) throw new UserFacingError("Section not found.");
  assertPostAccess(session.user, section.type);
  if (section.type === "NEWS" && section.slug === "daily") throw new UserFacingError("The default news section is required.");
  if (section._count.posts > 0) {
    throw new UserFacingError("Move or delete the posts in this section before removing it.");
  }

  await prisma.section.delete({ where: { id: sectionId } });
  await writeAudit(AUDIT_ACTIONS.sectionDelete, "Section", sectionId, { actorId: session.user.id }, { name: section.name });
}

/** Comments are public discussion — anyone signed in may write them. */
export async function createComment(input: CreateCommentInput) {
  const session = await assertCanComment();
  const post = await prisma.post.findUnique({
    where: { id: input.postId },
    select: { id: true, status: true, title: true },
  });
  if (!post || post.status !== "PUBLISHED") {
    throw new UserFacingError("Comments are open on published posts only.");
  }

  if (input.parentId) {
    const parent = await prisma.comment.findUnique({
      where: { id: input.parentId },
      select: { id: true, postId: true, parentId: true },
    });
    // Depth-1 rule: a reply must target a TOP-LEVEL comment of THIS post.
    if (!parent || parent.postId !== input.postId) {
      throw new UserFacingError("The comment you are replying to could not be found.");
    }
    if (parent.parentId !== null) {
      throw new UserFacingError("Replies are only one level deep — reply to the original comment.");
    }
  }

  const comment = await prisma.comment.create({
    data: { postId: input.postId, authorId: session.user.id, parentId: input.parentId, body: input.body },
  });
  // No audit row for comment creation (volume); deletion is audited because
  // it is a moderation act (see deleteComment).
  return comment;
}

export async function deleteComment(commentId: string, moderationOnly: boolean) {
  const session = await getSession();
  if (!session) throw new AuthorizationError("Sign in to manage comments.");
  const canModerate = can(session.user, "content.moderate");
  if (moderationOnly && !canModerate) throw new AuthorizationError("Editor access required.", 403);

  return prisma.$transaction(async (tx) => {
    const comment = await tx.comment.findUnique({
      where: { id: commentId },
      select: { id: true, authorId: true, postId: true },
    });
    if (!comment) throw new UserFacingError("Comment not found.");
    const isAuthor = comment.authorId === session.user.id;
    if (!isAuthor && !canModerate) {
      throw new AuthorizationError("You can only delete your own comments.", 403);
    }
    if (canModerate) await tx.comment.deleteMany({ where: { parentId: commentId } });
    const removed = await tx.comment.deleteMany({ where: { id: commentId, replies: { none: {} } } });
    if (!removed.count) throw new UserFacingError("Comments with replies can only be deleted by a moderator.");
    await tx.auditLog.create({
      data: {
        actorId: session.user.id, action: AUDIT_ACTIONS.commentDelete, entityType: "Comment",
        entityId: commentId, metadata: { postId: comment.postId, moderated: moderationOnly || !isAuthor },
      },
    });
  });
}
