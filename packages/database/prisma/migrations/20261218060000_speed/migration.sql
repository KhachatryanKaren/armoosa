-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "speed_limit" INTEGER NOT NULL DEFAULT 80;

-- AlterTable
ALTER TABLE "driver_position" ADD COLUMN     "speed" DOUBLE PRECISION;
