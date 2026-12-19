-- AlterTable
ALTER TABLE "run" ADD COLUMN     "run_schedule_id" UUID,
ADD COLUMN     "unit_id" UUID;

-- AlterTable
ALTER TABLE "trip" ADD COLUMN     "standing_order_id" UUID;

-- CreateTable
CREATE TABLE "unit" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "driver_id" UUID,
    "vehicle_id" UUID,
    "garage_id" UUID,
    "notes" TEXT,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_schedule" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "weekdays" TEXT[],
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "unit_id" UUID,
    "driver_id" UUID,
    "vehicle_id" UUID,
    "attendants" INTEGER NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "run_schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_schedule_day" (
    "company_id" UUID NOT NULL,
    "run_schedule_id" UUID NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "run_schedule_day_pkey" PRIMARY KEY ("company_id","run_schedule_id","day")
);

-- CreateTable
CREATE TABLE "standing_order" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "weekdays" TEXT[],
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "pickup_time" TEXT NOT NULL,
    "window_minutes" INTEGER,
    "appointment_time" TEXT,
    "return_trip" TEXT NOT NULL,
    "return_time" TEXT,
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
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "standing_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "standing_order_day" (
    "company_id" UUID NOT NULL,
    "standing_order_id" UUID NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "standing_order_day_pkey" PRIMARY KEY ("company_id","standing_order_id","day")
);

-- CreateIndex
CREATE INDEX "unit_company_id_driver_id_idx" ON "unit"("company_id", "driver_id");

-- CreateIndex
CREATE INDEX "unit_company_id_vehicle_id_idx" ON "unit"("company_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "unit_company_id_garage_id_idx" ON "unit"("company_id", "garage_id");

-- CreateIndex
CREATE UNIQUE INDEX "unit_company_id_id_key" ON "unit"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "unit_company_id_number_key" ON "unit"("company_id", "number");

-- CreateIndex
CREATE INDEX "run_schedule_company_id_unit_id_idx" ON "run_schedule"("company_id", "unit_id");

-- CreateIndex
CREATE INDEX "run_schedule_company_id_driver_id_idx" ON "run_schedule"("company_id", "driver_id");

-- CreateIndex
CREATE INDEX "run_schedule_company_id_vehicle_id_idx" ON "run_schedule"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "run_schedule_company_id_id_key" ON "run_schedule"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "run_schedule_company_id_name_key" ON "run_schedule"("company_id", "name");

-- CreateIndex
CREATE INDEX "standing_order_company_id_member_id_idx" ON "standing_order"("company_id", "member_id");

-- CreateIndex
CREATE INDEX "standing_order_company_id_authorization_id_idx" ON "standing_order"("company_id", "authorization_id");

-- CreateIndex
CREATE UNIQUE INDEX "standing_order_company_id_id_key" ON "standing_order"("company_id", "id");

-- CreateIndex
CREATE INDEX "run_company_id_unit_id_idx" ON "run"("company_id", "unit_id");

-- CreateIndex
CREATE INDEX "run_company_id_run_schedule_id_idx" ON "run"("company_id", "run_schedule_id");

-- CreateIndex
CREATE INDEX "trip_company_id_standing_order_id_idx" ON "trip"("company_id", "standing_order_id");

-- AddForeignKey
ALTER TABLE "run" ADD CONSTRAINT "run_company_id_unit_id_fkey" FOREIGN KEY ("company_id", "unit_id") REFERENCES "unit"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run" ADD CONSTRAINT "run_company_id_run_schedule_id_fkey" FOREIGN KEY ("company_id", "run_schedule_id") REFERENCES "run_schedule"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip" ADD CONSTRAINT "trip_company_id_standing_order_id_fkey" FOREIGN KEY ("company_id", "standing_order_id") REFERENCES "standing_order"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "unit" ADD CONSTRAINT "unit_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit" ADD CONSTRAINT "unit_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "unit" ADD CONSTRAINT "unit_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "unit" ADD CONSTRAINT "unit_company_id_garage_id_fkey" FOREIGN KEY ("company_id", "garage_id") REFERENCES "garage"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run_schedule" ADD CONSTRAINT "run_schedule_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_schedule" ADD CONSTRAINT "run_schedule_company_id_unit_id_fkey" FOREIGN KEY ("company_id", "unit_id") REFERENCES "unit"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run_schedule" ADD CONSTRAINT "run_schedule_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run_schedule" ADD CONSTRAINT "run_schedule_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "run_schedule_day" ADD CONSTRAINT "run_schedule_day_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_schedule_day" ADD CONSTRAINT "run_schedule_day_company_id_run_schedule_id_fkey" FOREIGN KEY ("company_id", "run_schedule_id") REFERENCES "run_schedule"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "standing_order" ADD CONSTRAINT "standing_order_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "standing_order" ADD CONSTRAINT "standing_order_company_id_member_id_fkey" FOREIGN KEY ("company_id", "member_id") REFERENCES "member"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "standing_order" ADD CONSTRAINT "standing_order_company_id_pickup_facility_id_fkey" FOREIGN KEY ("company_id", "pickup_facility_id") REFERENCES "facility"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "standing_order" ADD CONSTRAINT "standing_order_company_id_dropoff_facility_id_fkey" FOREIGN KEY ("company_id", "dropoff_facility_id") REFERENCES "facility"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "standing_order" ADD CONSTRAINT "standing_order_company_id_level_of_service_id_fkey" FOREIGN KEY ("company_id", "level_of_service_id") REFERENCES "level_of_service"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "standing_order" ADD CONSTRAINT "standing_order_company_id_payer_id_fkey" FOREIGN KEY ("company_id", "payer_id") REFERENCES "payer"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "standing_order" ADD CONSTRAINT "standing_order_company_id_authorization_id_fkey" FOREIGN KEY ("company_id", "authorization_id") REFERENCES "authorization"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "standing_order_day" ADD CONSTRAINT "standing_order_day_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "standing_order_day" ADD CONSTRAINT "standing_order_day_company_id_standing_order_id_fkey" FOREIGN KEY ("company_id", "standing_order_id") REFERENCES "standing_order"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;



-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('unit');
CALL "protect_company_table"('run_schedule');
CALL "protect_company_table"('run_schedule_day');
CALL "protect_company_table"('standing_order');
CALL "protect_company_table"('standing_order_day');

-- A created day stays created, so nothing is planned twice.
REVOKE UPDATE, DELETE ON "run_schedule_day" FROM "armoosa_api";
REVOKE UPDATE, DELETE ON "standing_order_day" FROM "armoosa_api";
