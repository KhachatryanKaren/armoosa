-- CreateTable
CREATE TABLE "trip_charge" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "payer_id" UUID NOT NULL,
    "rate_schedule_id" UUID NOT NULL,
    "rate_name" TEXT NOT NULL,
    "rates" JSONB NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "loaded_miles" DECIMAL(6,2) NOT NULL,
    "deadhead_miles" DECIMAL(6,2) NOT NULL,
    "wait_minutes" INTEGER NOT NULL,
    "not_billed_reason" TEXT,
    "total" DECIMAL(14,2) NOT NULL,
    "is_outdated" BOOLEAN NOT NULL DEFAULT false,
    "saved_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trip_charge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_charge_line" (
    "company_id" UUID NOT NULL,
    "charge_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "code" TEXT,
    "units" DECIMAL(10,2) NOT NULL,
    "rate" DECIMAL(10,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "trip_charge_line_pkey" PRIMARY KEY ("company_id","charge_id","position")
);

-- CreateIndex
CREATE INDEX "trip_charge_company_id_payer_id_idx" ON "trip_charge"("company_id", "payer_id");

-- CreateIndex
CREATE INDEX "trip_charge_company_id_rate_schedule_id_idx" ON "trip_charge"("company_id", "rate_schedule_id");

-- CreateIndex
CREATE UNIQUE INDEX "trip_charge_company_id_id_key" ON "trip_charge"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "trip_charge_company_id_trip_id_key" ON "trip_charge"("company_id", "trip_id");

-- AddForeignKey
ALTER TABLE "trip_charge" ADD CONSTRAINT "trip_charge_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_charge" ADD CONSTRAINT "trip_charge_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_charge" ADD CONSTRAINT "trip_charge_company_id_payer_id_fkey" FOREIGN KEY ("company_id", "payer_id") REFERENCES "payer"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_charge" ADD CONSTRAINT "trip_charge_company_id_rate_schedule_id_fkey" FOREIGN KEY ("company_id", "rate_schedule_id") REFERENCES "rate_schedule"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_charge_line" ADD CONSTRAINT "trip_charge_line_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_charge_line" ADD CONSTRAINT "trip_charge_line_company_id_charge_id_fkey" FOREIGN KEY ("company_id", "charge_id") REFERENCES "trip_charge"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('trip_charge');
CALL "protect_company_table"('trip_charge_line');
