-- AlterTable
ALTER TABLE "trip" ADD COLUMN     "payer_trip_number" TEXT;

-- CreateIndex
CREATE INDEX "trip_company_id_payer_trip_number_idx" ON "trip"("company_id", "payer_trip_number");
