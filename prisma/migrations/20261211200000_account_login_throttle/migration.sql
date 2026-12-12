CREATE TABLE "LoginThrottle" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "failures" INTEGER NOT NULL,
    "expiresAtMs" BIGINT NOT NULL
);
CREATE INDEX "LoginThrottle_expiresAtMs_idx" ON "LoginThrottle"("expiresAtMs");
