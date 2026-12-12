/**
 * View models for the course engine.
 *
 * VM rules (docs/04): dates are ISO strings, BigInt sizes are strings, and a
 * VM never carries a field the view does not need. Raw markdown reaches the
 * page as `description` — it is rendered only by the hardened
 * MarkdownRenderer, never injected as HTML.
 */

/** Card-level view of a course (public listing + homepage strip). */
export interface CourseListItemVM {
  id: string;
  slug: string;
  title: string;
  /** `/api/files/…` storage path, or null when the course has no cover. */
  coverImage: string | null;
  priceCents: number;
  currency: string;
  fileCount: number;
  includeItems: string[];
  sortOrder: number;
}

/** Detail page view — adds the markdown body and the size of the bundle. */
export interface CourseDetailVM extends CourseListItemVM {
  /** Raw markdown — render only via MarkdownRenderer. */
  descriptionLocale: "fa" | "en";
  description: string;
  isActive: boolean;
  /** BigInt sum over the course files; string at the JSON boundary. */
  totalSizeBytes: string;
}

/** One downloadable file of a course, as shown on “My courses”. */
export interface CourseFileVM {
  id: string;
  title: string;
  /** `/api/files/<key>` — the egress route enrolls + counts the download. */
  href: string;
  /** BigInt size; string at the JSON boundary. */
  sizeBytes: string;
  mimeType: string;
  downloadCount: number;
  createdAt: string;
}

/** A course the viewer is enrolled in, with its downloadable files. */
export interface MyCourseVM {
  courseId: string;
  slug: string;
  title: string;
  coverImage: string | null;
  enrolledAt: string;
  files: CourseFileVM[];
}
