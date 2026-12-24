import { isAdmin, isEditor, type Role } from "@/core/auth/permissions";
import type { ContentType, PostStatus } from "@/core/db/generated/client";

export function canAuthorContent(user: { role: Role }, type: ContentType) {
  if (user.role === "ANALYST") return type === "ANALYSIS" || type === "NEWS";
  return type === "NEWS" ? isAdmin(user) : isEditor(user);
}

export function editorialStatuses(role: Role, type: ContentType, current?: PostStatus): PostStatus[] {
  if (type !== "NEWS") return ["DRAFT", "PUBLISHED"];
  if (role === "ANALYST" && current === "PUBLISHED") return [];
  if (role === "ADMIN" && (current === "IN_REVIEW" || current === "PUBLISHED")) {
    return ["DRAFT", "IN_REVIEW", "PUBLISHED"];
  }
  return ["DRAFT", "IN_REVIEW"];
}
