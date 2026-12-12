CREATE INDEX "User_isActive_lastActivityAt_idx" ON "User"("isActive", "lastActivityAt");
CREATE INDEX "Post_type_status_views_id_idx" ON "Post"("type", "status", "views" DESC, "id");
CREATE INDEX "CourseFile_downloadCount_id_idx" ON "CourseFile"("downloadCount" DESC, "id");
CREATE INDEX "Order_paidAt_idx" ON "Order"("paidAt");
CREATE INDEX "Order_refundedAt_idx" ON "Order"("refundedAt");
