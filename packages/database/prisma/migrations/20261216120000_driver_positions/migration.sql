-- CreateTable
CREATE TABLE "driver_position" (
    "company_id" UUID NOT NULL,
    "id" UUID NOT NULL,
    "shift_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_position_pkey" PRIMARY KEY ("company_id","id")
);

-- CreateIndex
CREATE INDEX "driver_position_company_id_shift_id_recorded_at_idx" ON "driver_position"("company_id", "shift_id", "recorded_at");

-- AddForeignKey
ALTER TABLE "driver_position" ADD CONSTRAINT "driver_position_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_position" ADD CONSTRAINT "driver_position_company_id_shift_id_fkey" FOREIGN KEY ("company_id", "shift_id") REFERENCES "driver_shift"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('driver_position');

-- Where a driver was is never changed.
REVOKE UPDATE, DELETE ON "driver_position" FROM "armoosa_api";
CREATE TRIGGER "driver_position_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "driver_position"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
