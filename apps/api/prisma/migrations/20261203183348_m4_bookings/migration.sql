/*
  Warnings:

  - DeliveryAddOn.orderId is required. Safe: no add-on lines exist before M4.

*/
-- AlterTable
ALTER TABLE "DeliveryAddOn" ADD COLUMN     "orderId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "cancelledAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "DeliveryAddOn_orderId_idx" ON "DeliveryAddOn"("orderId");

-- CreateIndex
CREATE INDEX "DeliveryAddOn_addOnId_status_idx" ON "DeliveryAddOn"("addOnId", "status");

-- AddForeignKey
ALTER TABLE "DeliveryAddOn" ADD CONSTRAINT "DeliveryAddOn_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- At most one open payment per order awaiting review (mirrors subscriptions).
CREATE UNIQUE INDEX "Payment_order_open_key"
  ON "Payment" ("orderId")
  WHERE "orderId" IS NOT NULL AND "status" IN ('PENDING', 'SUBMITTED');
