-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "late_repeat_minutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "will_call_wait_minutes" INTEGER NOT NULL DEFAULT 45;

