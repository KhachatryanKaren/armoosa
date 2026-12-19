-- AlterTable
ALTER TABLE "incident" ADD COLUMN     "run_id" UUID,
ADD COLUMN     "trip_id" UUID;

-- CreateIndex
CREATE INDEX "incident_company_id_run_id_idx" ON "incident"("company_id", "run_id");

-- CreateIndex
CREATE INDEX "incident_company_id_trip_id_idx" ON "incident"("company_id", "trip_id");

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_company_id_run_id_fkey" FOREIGN KEY ("company_id", "run_id") REFERENCES "run"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

