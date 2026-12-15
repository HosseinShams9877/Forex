import { getTranslator } from "@/core/i18n/server";
import { Download } from "lucide-react";

import { formatBytes } from "../lib/viewmodels";
import type { CourseFileVM } from "../types/domain";

/**
 * The download list of one enrolled course. Each entry is a plain anchor to
 * `/api/files/<key>` — the egress route authenticates the session, checks
 * enrollment, rate-limits, counts the download, and forces
 * `attachment` + nosniff. Nothing here trusts the browser to do it.
 */

export interface CourseFileListProps {
  files: CourseFileVM[];
}

export async function CourseFileList({ files }: CourseFileListProps) {
  const t = await getTranslator();
  if (files.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border-strong bg-surface px-4 py-6 text-sm text-muted">{t("No downloadable files for this course yet.")}</p>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {files.map((file) => (
        <li key={file.id}>
          <a
            href={file.href}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl bg-surface-muted px-3 py-2.5 text-sm transition-colors hover:bg-primary/10"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2.5">
              <Download className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="font-medium text-foreground [overflow-wrap:anywhere]">{file.title}</span>
            </span>
            <span className="flex items-center gap-2 text-xs text-subtle">
              <span className="tabular-nums">{formatBytes(BigInt(file.sizeBytes))}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{file.downloadCount.toLocaleString(t.intl)}{" "}{t("downloads")}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
