-- AlterTable
ALTER TABLE "invoice" ADD COLUMN     "member_id" UUID;

-- CreateIndex
CREATE INDEX "invoice_company_id_member_id_idx" ON "invoice"("company_id", "member_id");

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_company_id_member_id_fkey" FOREIGN KEY ("company_id", "member_id") REFERENCES "member"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

