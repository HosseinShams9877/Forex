/**
 * Audit actions for the course engine. The generic writer (`writeAudit`)
 * lives in the content engine, where the audit model first got writers in
 * phase 3; it is imported through the content module's public barrel, as the
 * ESLint boundary rules require for any cross-module import.
 */
export const COURSE_AUDIT_ACTIONS = {
  courseCreate: "course.create",
  courseUpdate: "course.update",
  courseToggle: "course.toggle",
  courseDelete: "course.delete",
  courseFileAdd: "course.file.add",
  courseFileDelete: "course.file.delete",
  courseDownload: "course.download",
} as const;

export type CourseAuditAction = (typeof COURSE_AUDIT_ACTIONS)[keyof typeof COURSE_AUDIT_ACTIONS];
