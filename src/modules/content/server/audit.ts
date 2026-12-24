import { prisma } from "@/core/db/prisma";

/**
 * Audit trail writer for content mutations.
 *
 * `metadata` is write-only by design (docs/02): SQLite stores Json as TEXT,
 * so nothing ever queries into it. Never put sensitive or user-identifying
 * data here beyond what the action itself already names.
 */

export const AUDIT_ACTIONS = {
  sectionCreate: "content.section.create",
  sectionUpdate: "content.section.update",
  sectionDelete: "content.section.delete",
  postCreate: "content.post.create",
  postUpdate: "content.post.update",
  postPublish: "content.post.publish",
  postUnpublish: "content.post.unpublish",
  postDelete: "content.post.delete",
  newsSubmit: "content.news.submit",
  newsApprove: "content.news.approve",
  newsReturn: "content.news.return",
  commentDelete: "content.comment.delete",
} as const;

/** The closed set of actions this engine writes to the audit log. */
export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export interface AuditContext {
  actorId: string | null;
  ip?: string;
}

/** Thin wrapper: one row per audit-worthy mutation. Failures are logged, not
 *  thrown — an audit write must never break the business operation. */
export async function writeAudit(
  action: string,
  entityType: string,
  entityId: string,
  { actorId, ip }: AuditContext,
  metadata?: Record<string, unknown>,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId,
        action,
        entityType,
        entityId,
        metadata: metadata ? { ...metadata, ...(ip ? { ip } : {}) } : ip ? { ip } : undefined,
      },
    });
  } catch (error) {
    console.error(`[audit] failed to record "${action}" on ${entityType}:${entityId}`, error);
  }
}
