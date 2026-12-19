-- AlterTable
ALTER TABLE "rate_schedule" ADD COLUMN     "deadhead_code" TEXT,
ADD COLUMN     "escort_code" TEXT,
ADD COLUMN     "mile_rounding" TEXT NOT NULL DEFAULT 'EXACT',
ADD COLUMN     "no_show_code" TEXT,
ADD COLUMN     "wait_block_minutes" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "payer" ADD COLUMN     "claim_addresses" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "claim_default_diagnosis" TEXT,
ADD COLUMN     "claim_night_modifier" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "claim_per_day" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "claim_place_letters" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "claim_place_of_service" TEXT NOT NULL DEFAULT '41',
ADD COLUMN     "claim_provider_number" TEXT,
ADD COLUMN     "claim_times" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "claim_type" TEXT NOT NULL DEFAULT 'NO_CLAIMS';

-- AlterTable
ALTER TABLE "trip_charge" ADD COLUMN     "claim_id" UUID;

-- CreateTable
CREATE TABLE "claim_setup" (
    "company_id" UUID NOT NULL,
    "name" TEXT,
    "npi" TEXT,
    "tax_id" TEXT,
    "taxonomy" TEXT,
    "street" TEXT,
    "unit" TEXT,
    "city" TEXT,
    "state" TEXT,
    "zip" TEXT,
    "contact_name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "submitter_id_type" TEXT NOT NULL,
    "submitter_id" TEXT,
    "receiver_id_type" TEXT NOT NULL,
    "receiver_id" TEXT,
    "receiver_name" TEXT,
    "signatures_on_file" BOOLEAN NOT NULL,
    "is_test" BOOLEAN NOT NULL,
    "last_batch_number" INTEGER NOT NULL DEFAULT 0,
    "last_claim_number" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "claim_setup_pkey" PRIMARY KEY ("company_id")
);

-- CreateTable
CREATE TABLE "claim_batch" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "payer_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "is_test" BOOLEAN NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "content" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "saved_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "claim_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "service_date" DATE NOT NULL,
    "trip_count" INTEGER NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "claim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "claim_batch_company_id_payer_id_idx" ON "claim_batch"("company_id", "payer_id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_batch_company_id_id_key" ON "claim_batch"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_batch_company_id_number_key" ON "claim_batch"("company_id", "number");

-- CreateIndex
CREATE INDEX "claim_company_id_batch_id_idx" ON "claim"("company_id", "batch_id");

-- CreateIndex
CREATE INDEX "claim_company_id_member_id_idx" ON "claim"("company_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_company_id_id_key" ON "claim"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_company_id_number_key" ON "claim"("company_id", "number");

-- CreateIndex
CREATE INDEX "trip_charge_company_id_claim_id_idx" ON "trip_charge"("company_id", "claim_id");

-- AddForeignKey
ALTER TABLE "trip_charge" ADD CONSTRAINT "trip_charge_company_id_claim_id_fkey" FOREIGN KEY ("company_id", "claim_id") REFERENCES "claim"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "claim_setup" ADD CONSTRAINT "claim_setup_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_batch" ADD CONSTRAINT "claim_batch_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_batch" ADD CONSTRAINT "claim_batch_company_id_payer_id_fkey" FOREIGN KEY ("company_id", "payer_id") REFERENCES "payer"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "claim" ADD CONSTRAINT "claim_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim" ADD CONSTRAINT "claim_company_id_batch_id_fkey" FOREIGN KEY ("company_id", "batch_id") REFERENCES "claim_batch"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "claim" ADD CONSTRAINT "claim_company_id_member_id_fkey" FOREIGN KEY ("company_id", "member_id") REFERENCES "member"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;



-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

-- A trip is billed once: on an invoice or on a claim.
ALTER TABLE "trip_charge" ADD CONSTRAINT "trip_charge_billed_once" CHECK ("invoice_id" IS NULL OR "claim_id" IS NULL);

CALL "protect_company_table"('claim_setup');
CALL "protect_company_table"('claim_batch');
CALL "protect_company_table"('claim');
