-- M3: subscriptions, payments, addresses.

-- Payments now store the storage key of the screenshot (read via signed URL), not a URL.
ALTER TABLE "Payment" RENAME COLUMN "screenshotUrl" TO "screenshotKey";
ALTER TABLE "Payment"
  ADD COLUMN "rejectionReason" TEXT,
  ADD COLUMN "submittedAt" TIMESTAMP(3);

-- Customers "delete" addresses by archiving: deliveries and plans still reference them.
ALTER TABLE "Address" ADD COLUMN "archivedAt" TIMESTAMP(3);

-- Finding a customer's free days per slot.
DROP INDEX "Delivery_userId_date_idx";
CREATE INDEX "Delivery_userId_slot_date_idx" ON "Delivery"("userId", "slot", "date");

-- At most one live payment per subscription awaiting review.
CREATE UNIQUE INDEX "Payment_subscription_open_key"
  ON "Payment" ("subscriptionId")
  WHERE "subscriptionId" IS NOT NULL AND "status" IN ('PENDING', 'SUBMITTED');
