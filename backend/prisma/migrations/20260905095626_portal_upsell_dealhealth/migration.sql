-- CreateEnum
CREATE TYPE "NegotiationMessageType" AS ENUM ('comment', 'counter_discount', 'confirm');

-- CreateEnum
CREATE TYPE "DealHealthAlertType" AS ENUM ('stalled_deal', 'discount_anomaly');

-- CreateEnum
CREATE TYPE "DealHealthAlertStatus" AS ENUM ('open', 'nudged', 'escalated', 'resolved');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "cost" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "magic_link_tokens" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "magic_link_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "negotiation_messages" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "quotationLineId" TEXT,
    "type" "NegotiationMessageType" NOT NULL,
    "comment" TEXT,
    "counterDiscountPercent" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "negotiation_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upsell_rules" (
    "id" TEXT NOT NULL,
    "sourceProductId" TEXT NOT NULL,
    "suggestedProductId" TEXT NOT NULL,
    "coPurchaseWeight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "promoted" BOOLEAN NOT NULL DEFAULT false,
    "minMarginThreshold" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "upsell_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_health_alerts" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "type" "DealHealthAlertType" NOT NULL,
    "status" "DealHealthAlertStatus" NOT NULL DEFAULT 'open',
    "detail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deal_health_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "magic_link_tokens_tokenHash_key" ON "magic_link_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "magic_link_tokens_customerId_idx" ON "magic_link_tokens"("customerId");

-- CreateIndex
CREATE INDEX "negotiation_messages_quotationId_createdAt_idx" ON "negotiation_messages"("quotationId", "createdAt");

-- CreateIndex
CREATE INDEX "upsell_rules_sourceProductId_idx" ON "upsell_rules"("sourceProductId");

-- CreateIndex
CREATE INDEX "deal_health_alerts_status_createdAt_idx" ON "deal_health_alerts"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "deal_health_alerts_quotationId_type_idx" ON "deal_health_alerts"("quotationId", "type");

-- AddForeignKey
ALTER TABLE "magic_link_tokens" ADD CONSTRAINT "magic_link_tokens_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "negotiation_messages" ADD CONSTRAINT "negotiation_messages_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "negotiation_messages" ADD CONSTRAINT "negotiation_messages_quotationLineId_fkey" FOREIGN KEY ("quotationLineId") REFERENCES "quotation_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upsell_rules" ADD CONSTRAINT "upsell_rules_sourceProductId_fkey" FOREIGN KEY ("sourceProductId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upsell_rules" ADD CONSTRAINT "upsell_rules_suggestedProductId_fkey" FOREIGN KEY ("suggestedProductId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_health_alerts" ADD CONSTRAINT "deal_health_alerts_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
