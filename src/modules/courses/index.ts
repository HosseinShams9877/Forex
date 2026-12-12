/**
 * The public surface of the course engine.
 *
 * Everything cross-module consumers (the `src/app` routes, the homepage, the
 * dashboard) need is re-exported here; internal files (`server/services`,
 * `lib/viewmodels`, …) are not importable outside this module by the ESLint
 * boundary rules.
 */

export { CourseCard } from "./components/course-card";
export { CourseFileList } from "./components/course-file-list";
export { AdminCourseList, AdminCourseEditor } from "./components/admin-courses";
export { getDownloadMetrics } from "./server/admin-queries";

export {
  listActiveCourses,
  listPublicCoursePaths,
  listFeaturedCourses,
  getCourseBySlug,
  listMyCourses,
  countMyCourses,
  isUserEnrolled,
  /** Proxy-side existence guard (see `src/proxy.ts`). */
  activeCourseSlugExists,
} from "./server/queries";

export {
  createCourseAction,
  updateCourseAction,
  toggleCourseActiveAction,
  deleteCourseAction,
  addCourseFileAction,
  deleteCourseFileAction,
} from "./server/actions";

export {
  prepareCourseDownload,
  recordCourseDownload,
  type DownloadGrant,
} from "./server/services";

export {
  COURSE_AUDIT_ACTIONS,
  type CourseAuditAction,
} from "./server/audit";

export {
  createCourseSchema,
  updateCourseSchema,
  toggleCourseActiveSchema,
  deleteCourseSchema,
  addCourseFileSchema,
  deleteCourseFileSchema,
  storageKeySchema,
  listCoursesQuerySchema,
  type CreateCourseInput,
  type UpdateCourseInput,
  type AddCourseFileInput,
  type ListCoursesQuery,
} from "./lib/schemas";

export { formatBytes } from "./lib/viewmodels";

export type {
  CourseListItemVM,
  CourseDetailVM,
  CourseFileVM,
  MyCourseVM,
} from "./types/domain";
