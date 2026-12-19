-- AlterTable
ALTER TABLE "driver_message" ADD COLUMN     "trip_id" UUID;

-- CreateIndex
CREATE INDEX "driver_message_company_id_trip_id_id_idx" ON "driver_message"("company_id", "trip_id", "id");

-- AddForeignKey
ALTER TABLE "driver_message" ADD CONSTRAINT "driver_message_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

