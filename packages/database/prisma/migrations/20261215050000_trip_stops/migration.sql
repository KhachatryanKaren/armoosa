-- CreateTable
CREATE TABLE "trip_stop" (
    "company_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "facility_id" UUID,
    "label" TEXT,
    "address" TEXT NOT NULL,

    CONSTRAINT "trip_stop_pkey" PRIMARY KEY ("company_id","trip_id","position")
);

-- CreateIndex
CREATE INDEX "trip_stop_company_id_facility_id_idx" ON "trip_stop"("company_id", "facility_id");

-- AddForeignKey
ALTER TABLE "trip_stop" ADD CONSTRAINT "trip_stop_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_stop" ADD CONSTRAINT "trip_stop_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_stop" ADD CONSTRAINT "trip_stop_company_id_facility_id_fkey" FOREIGN KEY ("company_id", "facility_id") REFERENCES "facility"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('trip_stop');
