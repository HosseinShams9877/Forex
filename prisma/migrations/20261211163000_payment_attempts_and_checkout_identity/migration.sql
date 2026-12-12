ALTER TABLE "Order" ADD COLUMN "checkoutKey" TEXT;
ALTER TABLE "Order" ADD COLUMN "paymentAttempt" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "Order_checkoutKey_key" ON "Order"("checkoutKey");
CREATE UNIQUE INDEX "Order_provider_providerReference_key" ON "Order"("provider", "providerReference");
