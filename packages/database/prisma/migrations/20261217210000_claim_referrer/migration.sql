-- AlterTable
ALTER TABLE "payer" ADD COLUMN     "claim_needs_referrer" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "authorization" ADD COLUMN     "referrer_first_name" TEXT,
ADD COLUMN     "referrer_last_name" TEXT,
ADD COLUMN     "referrer_npi" TEXT;

