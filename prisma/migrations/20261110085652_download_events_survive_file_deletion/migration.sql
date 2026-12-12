-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DownloadEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "courseFileId" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DownloadEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DownloadEvent_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DownloadEvent_courseFileId_fkey" FOREIGN KEY ("courseFileId") REFERENCES "CourseFile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_DownloadEvent" ("courseFileId", "courseId", "createdAt", "id", "ip", "userAgent", "userId") SELECT "courseFileId", "courseId", "createdAt", "id", "ip", "userAgent", "userId" FROM "DownloadEvent";
DROP TABLE "DownloadEvent";
ALTER TABLE "new_DownloadEvent" RENAME TO "DownloadEvent";
CREATE INDEX "DownloadEvent_userId_createdAt_idx" ON "DownloadEvent"("userId", "createdAt");
CREATE INDEX "DownloadEvent_courseFileId_createdAt_idx" ON "DownloadEvent"("courseFileId", "createdAt");
CREATE INDEX "DownloadEvent_createdAt_idx" ON "DownloadEvent"("createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
