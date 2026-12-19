-- AlterTable
ALTER TABLE "trip_charge" ADD COLUMN     "corrects_claim_id" UUID;

-- AlterTable
ALTER TABLE "claim" ADD COLUMN     "answer" TEXT,
ADD COLUMN     "corrects_id" UUID,
ADD COLUMN     "is_corrected" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "paid" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "payer_number" TEXT;

-- CreateTable
CREATE TABLE "claim_answer" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "claim_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "answered_on" DATE NOT NULL,
    "amount" DECIMAL(14,2),
    "payer_number" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "saved_by_name" TEXT NOT NULL,
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "claim_answer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "claim_answer_company_id_claim_id_idx" ON "claim_answer"("company_id", "claim_id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_answer_company_id_id_key" ON "claim_answer"("company_id", "id");

-- CreateIndex
CREATE INDEX "trip_charge_company_id_corrects_claim_id_idx" ON "trip_charge"("company_id", "corrects_claim_id");

-- CreateIndex
CREATE INDEX "claim_company_id_corrects_id_idx" ON "claim"("company_id", "corrects_id");

-- AddForeignKey
ALTER TABLE "trip_charge" ADD CONSTRAINT "trip_charge_company_id_corrects_claim_id_fkey" FOREIGN KEY ("company_id", "corrects_claim_id") REFERENCES "claim"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "claim" ADD CONSTRAINT "claim_company_id_corrects_id_fkey" FOREIGN KEY ("company_id", "corrects_id") REFERENCES "claim"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "claim_answer" ADD CONSTRAINT "claim_answer_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_answer" ADD CONSTRAINT "claim_answer_company_id_claim_id_fkey" FOREIGN KEY ("company_id", "claim_id") REFERENCES "claim"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;



-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

ALTER TABLE "claim" ADD CONSTRAINT "claim_paid_within_total" CHECK ("paid" BETWEEN 0 AND "total");

CALL "protect_company_table"('claim_answer');
