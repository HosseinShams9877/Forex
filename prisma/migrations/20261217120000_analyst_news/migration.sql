CREATE INDEX "Post_authorId_type_updatedAt_idx" ON "Post"("authorId", "type", "updatedAt");
INSERT INTO "Section" ("id", "type", "name", "nameFa", "slug", "updatedAt")
VALUES ('newsdaily0000000000000001', 'NEWS', 'Daily news', 'اخبار روز', 'daily', CURRENT_TIMESTAMP);
