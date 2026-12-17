-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "trip_odometer" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "trip" ADD COLUMN     "dropoff_odometer" INTEGER,
ADD COLUMN     "pickup_odometer" INTEGER,
ADD COLUMN     "unsigned_reason" TEXT;

-- AlterTable
ALTER TABLE "driver_shift" ADD COLUMN     "signature" TEXT;
