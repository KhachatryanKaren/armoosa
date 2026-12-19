-- CreateTable
CREATE TABLE "report_adjustment" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "trip_id" UUID,
    "run_id" UUID,
    "figure" TEXT NOT NULL,
    "calculated" DECIMAL(14,2),
    "value" DECIMAL(14,2),
    "reason" TEXT NOT NULL,
    "reverses_id" UUID,
    "actor_id" UUID NOT NULL,
    "actor_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_adjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_adjustment_company_id_trip_id_idx" ON "report_adjustment"("company_id", "trip_id");

-- CreateIndex
CREATE INDEX "report_adjustment_company_id_run_id_idx" ON "report_adjustment"("company_id", "run_id");

-- CreateIndex
CREATE UNIQUE INDEX "report_adjustment_company_id_id_key" ON "report_adjustment"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "report_adjustment_company_id_reverses_id_key" ON "report_adjustment"("company_id", "reverses_id");

-- AddForeignKey
ALTER TABLE "report_adjustment" ADD CONSTRAINT "report_adjustment_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_adjustment" ADD CONSTRAINT "report_adjustment_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "report_adjustment" ADD CONSTRAINT "report_adjustment_company_id_run_id_fkey" FOREIGN KEY ("company_id", "run_id") REFERENCES "run"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "report_adjustment" ADD CONSTRAINT "report_adjustment_company_id_reverses_id_fkey" FOREIGN KEY ("company_id", "reverses_id") REFERENCES "report_adjustment"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

-- Every adjustment is about exactly one trip or one run.
ALTER TABLE "report_adjustment" ADD CONSTRAINT "report_adjustment_one_target"
  CHECK (("trip_id" IS NULL) <> ("run_id" IS NULL));

CALL "protect_company_table"('report_adjustment');

-- An adjustment is taken back with a new row and never changed.
REVOKE UPDATE, DELETE ON "report_adjustment" FROM "armoosa_api";
CREATE TRIGGER "report_adjustment_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "report_adjustment"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
