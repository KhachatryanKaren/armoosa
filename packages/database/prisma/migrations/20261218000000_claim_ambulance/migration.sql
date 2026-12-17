-- AlterTable
ALTER TABLE "level_of_service" ADD COLUMN     "is_ambulance" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "authorization" ADD COLUMN     "ambulance_conditions" TEXT,
ADD COLUMN     "ambulance_reason" TEXT NOT NULL DEFAULT 'NO_AMBULANCE',
ADD COLUMN     "is_own_number" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stretcher_purpose" TEXT;

