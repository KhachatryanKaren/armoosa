-- CreateTable
CREATE TABLE "run_reading" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "plan_version" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "run_reading_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "run_reading_company_id_driver_id_idx" ON "run_reading"("company_id", "driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "run_reading_company_id_run_id_driver_id_key" ON "run_reading"("company_id", "run_id", "driver_id");

-- AddForeignKey
ALTER TABLE "run_reading" ADD CONSTRAINT "run_reading_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_reading" ADD CONSTRAINT "run_reading_company_id_run_id_fkey" FOREIGN KEY ("company_id", "run_id") REFERENCES "run"("company_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run_reading" ADD CONSTRAINT "run_reading_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('run_reading');
