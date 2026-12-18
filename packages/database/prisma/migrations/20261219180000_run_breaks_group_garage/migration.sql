-- AlterTable
ALTER TABLE "run" ADD COLUMN     "breaks" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "garage_id" UUID,
ADD COLUMN     "vehicle_group_id" UUID;

-- AlterTable
ALTER TABLE "run_schedule" ADD COLUMN     "breaks" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "garage_id" UUID,
ADD COLUMN     "vehicle_group_id" UUID;

-- CreateIndex
CREATE INDEX "run_company_id_vehicle_group_id_idx" ON "run"("company_id", "vehicle_group_id");

-- CreateIndex
CREATE INDEX "run_company_id_garage_id_idx" ON "run"("company_id", "garage_id");

-- CreateIndex
CREATE INDEX "run_schedule_company_id_vehicle_group_id_idx" ON "run_schedule"("company_id", "vehicle_group_id");

-- CreateIndex
CREATE INDEX "run_schedule_company_id_garage_id_idx" ON "run_schedule"("company_id", "garage_id");

-- AddForeignKey
ALTER TABLE "run" ADD CONSTRAINT "run_company_id_vehicle_group_id_fkey" FOREIGN KEY ("company_id", "vehicle_group_id") REFERENCES "vehicle_group"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run" ADD CONSTRAINT "run_company_id_garage_id_fkey" FOREIGN KEY ("company_id", "garage_id") REFERENCES "garage"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run_schedule" ADD CONSTRAINT "run_schedule_company_id_vehicle_group_id_fkey" FOREIGN KEY ("company_id", "vehicle_group_id") REFERENCES "vehicle_group"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run_schedule" ADD CONSTRAINT "run_schedule_company_id_garage_id_fkey" FOREIGN KEY ("company_id", "garage_id") REFERENCES "garage"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
