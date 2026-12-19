-- CreateTable
CREATE TABLE "driver_dispatcher" (
    "company_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "driver_dispatcher_pkey" PRIMARY KEY ("company_id","driver_id","user_id")
);

-- CreateTable
CREATE TABLE "trip_dispatcher" (
    "company_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "trip_dispatcher_pkey" PRIMARY KEY ("company_id","trip_id","user_id")
);

-- CreateIndex
CREATE INDEX "driver_dispatcher_company_id_user_id_idx" ON "driver_dispatcher"("company_id", "user_id");

-- CreateIndex
CREATE INDEX "trip_dispatcher_company_id_user_id_idx" ON "trip_dispatcher"("company_id", "user_id");

-- AddForeignKey
ALTER TABLE "driver_dispatcher" ADD CONSTRAINT "driver_dispatcher_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_dispatcher" ADD CONSTRAINT "driver_dispatcher_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver_dispatcher" ADD CONSTRAINT "driver_dispatcher_company_id_user_id_fkey" FOREIGN KEY ("company_id", "user_id") REFERENCES "membership"("company_id", "user_id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_dispatcher" ADD CONSTRAINT "trip_dispatcher_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_dispatcher" ADD CONSTRAINT "trip_dispatcher_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_dispatcher" ADD CONSTRAINT "trip_dispatcher_company_id_user_id_fkey" FOREIGN KEY ("company_id", "user_id") REFERENCES "membership"("company_id", "user_id") ON DELETE CASCADE ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('driver_dispatcher');
CALL "protect_company_table"('trip_dispatcher');
