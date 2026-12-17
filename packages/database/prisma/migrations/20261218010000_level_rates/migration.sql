-- CreateTable
CREATE TABLE "level_rate" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "payer_id" UUID NOT NULL,
    "level_of_service_id" UUID NOT NULL,
    "rate_schedule_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "level_rate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "level_rate_company_id_level_of_service_id_idx" ON "level_rate"("company_id", "level_of_service_id");

-- CreateIndex
CREATE INDEX "level_rate_company_id_rate_schedule_id_idx" ON "level_rate"("company_id", "rate_schedule_id");

-- CreateIndex
CREATE UNIQUE INDEX "level_rate_company_id_id_key" ON "level_rate"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "level_rate_company_id_payer_id_level_of_service_id_key" ON "level_rate"("company_id", "payer_id", "level_of_service_id");

-- AddForeignKey
ALTER TABLE "level_rate" ADD CONSTRAINT "level_rate_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "level_rate" ADD CONSTRAINT "level_rate_company_id_payer_id_fkey" FOREIGN KEY ("company_id", "payer_id") REFERENCES "payer"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "level_rate" ADD CONSTRAINT "level_rate_company_id_level_of_service_id_fkey" FOREIGN KEY ("company_id", "level_of_service_id") REFERENCES "level_of_service"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "level_rate" ADD CONSTRAINT "level_rate_company_id_rate_schedule_id_fkey" FOREIGN KEY ("company_id", "rate_schedule_id") REFERENCES "rate_schedule"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Only the own company can read and change these rows.
CALL "protect_company_table"('level_rate');
