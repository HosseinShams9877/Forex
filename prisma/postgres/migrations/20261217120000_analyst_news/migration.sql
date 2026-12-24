ALTER TYPE "Role" ADD VALUE 'ANALYST';
ALTER TYPE "ContentType" ADD VALUE 'NEWS';
ALTER TYPE "PostStatus" ADD VALUE 'IN_REVIEW';

CREATE INDEX "Post_authorId_type_updatedAt_idx" ON "Post"("authorId", "type", "updatedAt");
