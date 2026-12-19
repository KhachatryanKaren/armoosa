-- AlterTable
ALTER TABLE "run" ADD COLUMN     "unchecked_by" TEXT;

-- AlterTable
ALTER TABLE "vehicle_inspection" ADD COLUMN     "driver_id" UUID,
ADD COLUMN     "own_defects" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "run_id" UUID,
ALTER COLUMN "shift_id" DROP NOT NULL;

-- Written by hand: the run and the driver of the checks that are saved already.
UPDATE "vehicle_inspection" i
SET "run_id" = s."run_id", "driver_id" = s."driver_id"
FROM "driver_shift" s
WHERE s."id" = i."shift_id" AND s."company_id" = i."company_id";

-- AlterTable
ALTER TABLE "vehicle_inspection" ALTER COLUMN "driver_id" SET NOT NULL,
ALTER COLUMN "run_id" SET NOT NULL;

-- DropIndex
DROP INDEX "vehicle_inspection_company_id_shift_id_phase_key";

-- CreateTable
CREATE TABLE "inspection_form" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "phase" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL,
    "is_required" BOOLEAN NOT NULL,
    "items" TEXT[],
    "questions" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inspection_form_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inspection_form_company_id_id_key" ON "inspection_form"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "inspection_form_company_id_phase_key" ON "inspection_form"("company_id", "phase");

-- CreateIndex
CREATE INDEX "vehicle_inspection_company_id_driver_id_idx" ON "vehicle_inspection"("company_id", "driver_id");

-- CreateIndex
CREATE INDEX "vehicle_inspection_company_id_shift_id_idx" ON "vehicle_inspection"("company_id", "shift_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_inspection_company_id_run_id_driver_id_vehicle_id_p_key" ON "vehicle_inspection"("company_id", "run_id", "driver_id", "vehicle_id", "phase");

-- AddForeignKey
ALTER TABLE "vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_run_id_fkey" FOREIGN KEY ("company_id", "run_id") REFERENCES "run"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "inspection_form" ADD CONSTRAINT "inspection_form_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Written by hand: company separation.
CALL "protect_company_table"('inspection_form');
