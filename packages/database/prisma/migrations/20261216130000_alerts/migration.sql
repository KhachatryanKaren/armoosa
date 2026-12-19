-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "appointment_risk_minutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "pickup_soon_minutes" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "handled_alert" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "subject_id" UUID NOT NULL,
    "moment" TIMESTAMPTZ(3) NOT NULL,
    "handled_by_id" UUID NOT NULL,
    "handled_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "handled_alert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "handled_alert_company_id_subject_id_kind_moment_key" ON "handled_alert"("company_id", "subject_id", "kind", "moment");

-- AddForeignKey
ALTER TABLE "handled_alert" ADD CONSTRAINT "handled_alert_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('handled_alert');

-- Who took care of what is never changed.
REVOKE UPDATE, DELETE ON "handled_alert" FROM "armoosa_api";
CREATE TRIGGER "handled_alert_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "handled_alert"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
