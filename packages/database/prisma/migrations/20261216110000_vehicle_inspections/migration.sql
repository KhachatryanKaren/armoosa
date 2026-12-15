-- CreateTable
CREATE TABLE "vehicle_inspection" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "shift_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "phase" TEXT NOT NULL,
    "defects" TEXT[],
    "note" TEXT,
    "is_safe" BOOLEAN NOT NULL,
    "inspected_at" TIMESTAMPTZ(3) NOT NULL,
    "resolution" TEXT,
    "resolved_by" TEXT,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_inspection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vehicle_inspection_company_id_inspected_at_idx" ON "vehicle_inspection"("company_id", "inspected_at");

-- CreateIndex
CREATE INDEX "vehicle_inspection_company_id_vehicle_id_idx" ON "vehicle_inspection"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_inspection_company_id_id_key" ON "vehicle_inspection"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_inspection_company_id_shift_id_phase_key" ON "vehicle_inspection"("company_id", "shift_id", "phase");

-- AddForeignKey
ALTER TABLE "vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_shift_id_fkey" FOREIGN KEY ("company_id", "shift_id") REFERENCES "driver_shift"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Written by hand: company separation.
CALL "protect_company_table"('vehicle_inspection');
