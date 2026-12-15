-- CreateTable
CREATE TABLE "no_show_approval" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "asked_by_id" UUID NOT NULL,
    "asked_by_name" TEXT NOT NULL,
    "answered_by_id" UUID,
    "answered_by_name" TEXT,
    "answer" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "no_show_approval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "no_show_approval_company_id_trip_id_idx" ON "no_show_approval"("company_id", "trip_id");

-- CreateIndex
CREATE INDEX "no_show_approval_company_id_status_idx" ON "no_show_approval"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "no_show_approval_company_id_id_key" ON "no_show_approval"("company_id", "id");

-- AddForeignKey
ALTER TABLE "no_show_approval" ADD CONSTRAINT "no_show_approval_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "no_show_approval" ADD CONSTRAINT "no_show_approval_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('no_show_approval');
