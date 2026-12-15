-- CreateEnum
CREATE TYPE "TripStatus" AS ENUM ('WILL_CALL', 'SCHEDULED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ON_BOARD', 'COMPLETED', 'NO_SHOW', 'CANCELLED', 'LATE_CANCEL');

-- CreateTable
CREATE TABLE "run" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "service_date" DATE NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "driver_id" UUID,
    "vehicle_id" UUID,
    "attendants" INTEGER NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "TripStatus" NOT NULL,
    "service_date" DATE NOT NULL,
    "member_id" UUID NOT NULL,
    "pickup_at" TIMESTAMPTZ(3),
    "window_minutes" INTEGER,
    "pickup_until" TIMESTAMPTZ(3),
    "appointment_at" TIMESTAMPTZ(3),
    "pickup_facility_id" UUID,
    "pickup_label" TEXT,
    "pickup_address" TEXT NOT NULL,
    "dropoff_facility_id" UUID,
    "dropoff_label" TEXT,
    "dropoff_address" TEXT NOT NULL,
    "level_of_service_id" UUID NOT NULL,
    "payer_id" UUID,
    "authorization_id" UUID,
    "escorts" INTEGER NOT NULL,
    "care_attendants" INTEGER NOT NULL,
    "notes" TEXT,
    "run_id" UUID,
    "no_show_reason_id" UUID,
    "outbound_trip_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_event" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "from_status" "TripStatus",
    "to_status" "TripStatus" NOT NULL,
    "actor_id" UUID,
    "actor_name" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_counter" (
    "company_id" UUID NOT NULL,
    "last_number" INTEGER NOT NULL,

    CONSTRAINT "trip_counter_pkey" PRIMARY KEY ("company_id")
);

-- CreateIndex
CREATE INDEX "run_company_id_driver_id_idx" ON "run"("company_id", "driver_id");

-- CreateIndex
CREATE INDEX "run_company_id_vehicle_id_idx" ON "run"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "run_company_id_id_key" ON "run"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "run_company_id_id_service_date_key" ON "run"("company_id", "id", "service_date");

-- CreateIndex
CREATE UNIQUE INDEX "run_company_id_service_date_name_key" ON "run"("company_id", "service_date", "name");

-- CreateIndex
CREATE INDEX "trip_company_id_service_date_status_idx" ON "trip"("company_id", "service_date", "status");

-- CreateIndex
CREATE INDEX "trip_company_id_member_id_service_date_idx" ON "trip"("company_id", "member_id", "service_date");

-- CreateIndex
CREATE INDEX "trip_company_id_run_id_idx" ON "trip"("company_id", "run_id");

-- CreateIndex
CREATE INDEX "trip_company_id_authorization_id_idx" ON "trip"("company_id", "authorization_id");

-- CreateIndex
CREATE UNIQUE INDEX "trip_company_id_id_key" ON "trip"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "trip_company_id_number_key" ON "trip"("company_id", "number");

-- CreateIndex
CREATE INDEX "trip_event_company_id_trip_id_idx" ON "trip_event"("company_id", "trip_id");

-- AddForeignKey
ALTER TABLE "run" ADD CONSTRAINT "run_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run" ADD CONSTRAINT "run_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run" ADD CONSTRAINT "run_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_member_id_fkey" FOREIGN KEY ("company_id", "member_id") REFERENCES "member"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_pickup_facility_id_fkey" FOREIGN KEY ("company_id", "pickup_facility_id") REFERENCES "facility"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_dropoff_facility_id_fkey" FOREIGN KEY ("company_id", "dropoff_facility_id") REFERENCES "facility"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_level_of_service_id_fkey" FOREIGN KEY ("company_id", "level_of_service_id") REFERENCES "level_of_service"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_payer_id_fkey" FOREIGN KEY ("company_id", "payer_id") REFERENCES "payer"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_authorization_id_fkey" FOREIGN KEY ("company_id", "authorization_id") REFERENCES "authorization"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_run_id_service_date_fkey" FOREIGN KEY ("company_id", "run_id", "service_date") REFERENCES "run"("company_id", "id", "service_date") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_no_show_reason_id_fkey" FOREIGN KEY ("company_id", "no_show_reason_id") REFERENCES "no_show_reason"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_outbound_trip_id_fkey" FOREIGN KEY ("company_id", "outbound_trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_event" ADD CONSTRAINT "trip_event_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_event" ADD CONSTRAINT "trip_event_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_counter" ADD CONSTRAINT "trip_counter_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('run');
CALL "protect_company_table"('trip');
CALL "protect_company_table"('trip_event');
CALL "protect_company_table"('trip_counter');

-- A trip is cancelled, never deleted. Its history cannot be changed.
REVOKE DELETE ON "trip" FROM "armoosa_api";
REVOKE UPDATE, DELETE ON "trip_event" FROM "armoosa_api";
CREATE TRIGGER "trip_event_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "trip_event"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();

ALTER TABLE "trip" ADD CONSTRAINT "trip_pickup_time" CHECK ("status" = 'WILL_CALL' OR "pickup_at" IS NOT NULL OR "status" = 'CANCELLED');
ALTER TABLE "trip" ADD CONSTRAINT "trip_run_status" CHECK ("run_id" IS NOT NULL OR "status" NOT IN ('ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ON_BOARD'));
