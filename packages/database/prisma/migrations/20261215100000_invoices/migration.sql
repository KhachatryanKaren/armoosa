-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "billing_address" TEXT,
ADD COLUMN     "billing_email" TEXT,
ADD COLUMN     "billing_phone" TEXT,
ADD COLUMN     "payment_instructions" TEXT,
ADD COLUMN     "tax_id" TEXT;

-- AlterTable
ALTER TABLE "payer" ADD COLUMN     "mailing_address" TEXT;

-- AlterTable
ALTER TABLE "trip_charge" ADD COLUMN     "invoice_id" UUID;

-- CreateTable
CREATE TABLE "invoice" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "payer_id" UUID NOT NULL,
    "number" TEXT,
    "status" TEXT NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "term_days" INTEGER NOT NULL,
    "note" TEXT,
    "currency" CHAR(3) NOT NULL,
    "issued_on" DATE,
    "due_on" DATE,
    "trip_count" INTEGER NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "document" JSONB,
    "paid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "void_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "paid_on" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "saved_by_name" TEXT NOT NULL,
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_counter" (
    "company_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "last_number" INTEGER NOT NULL,

    CONSTRAINT "invoice_counter_pkey" PRIMARY KEY ("company_id","year")
);

-- CreateIndex
CREATE INDEX "invoice_company_id_payer_id_idx" ON "invoice"("company_id", "payer_id");

-- CreateIndex
CREATE INDEX "invoice_company_id_status_due_on_idx" ON "invoice"("company_id", "status", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_company_id_id_key" ON "invoice"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_company_id_number_key" ON "invoice"("company_id", "number");

-- CreateIndex
CREATE INDEX "payment_company_id_invoice_id_idx" ON "payment"("company_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_company_id_id_key" ON "payment"("company_id", "id");

-- CreateIndex
CREATE INDEX "trip_charge_company_id_invoice_id_idx" ON "trip_charge"("company_id", "invoice_id");

-- AddForeignKey
ALTER TABLE "trip_charge" ADD CONSTRAINT "trip_charge_company_id_invoice_id_fkey" FOREIGN KEY ("company_id", "invoice_id") REFERENCES "invoice"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_company_id_payer_id_fkey" FOREIGN KEY ("company_id", "payer_id") REFERENCES "payer"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_company_id_invoice_id_fkey" FOREIGN KEY ("company_id", "invoice_id") REFERENCES "invoice"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoice_counter" ADD CONSTRAINT "invoice_counter_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('invoice');
CALL "protect_company_table"('payment');
CALL "protect_company_table"('invoice_counter');
