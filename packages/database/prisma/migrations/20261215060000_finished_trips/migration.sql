-- AlterTable
ALTER TABLE "trip" ADD COLUMN     "driver_id" UUID,
ADD COLUMN     "dropped_off_at" TIMESTAMPTZ(3),
ADD COLUMN     "is_outside" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "picked_up_at" TIMESTAMPTZ(3),
ADD COLUMN     "vehicle_id" UUID;

-- CreateIndex
CREATE INDEX "trip_company_id_driver_id_idx" ON "trip"("company_id", "driver_id");

-- CreateIndex
CREATE INDEX "trip_company_id_vehicle_id_idx" ON "trip"("company_id", "vehicle_id");

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

