-- AlterTable
ALTER TABLE "membership" ADD COLUMN     "driver_id" UUID;

-- AlterTable
ALTER TABLE "invitation" ADD COLUMN     "driver_id" UUID;

-- AlterTable
ALTER TABLE "trip_event" ADD COLUMN     "accuracy" DOUBLE PRECISION,
ADD COLUMN     "called_at" TIMESTAMPTZ(3),
ADD COLUMN     "happened_at" TIMESTAMPTZ(3),
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "request_id" UUID;

-- CreateTable
CREATE TABLE "driver_shift" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "start_odometer" INTEGER,
    "end_odometer" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "driver_shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_signature" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "signer" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "drawing" TEXT NOT NULL,
    "signed_at" TIMESTAMPTZ(3) NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_signature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "driver_shift_company_id_driver_id_idx" ON "driver_shift"("company_id", "driver_id");

-- CreateIndex
CREATE INDEX "driver_shift_company_id_vehicle_id_idx" ON "driver_shift"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_shift_company_id_id_key" ON "driver_shift"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_shift_company_id_run_id_driver_id_key" ON "driver_shift"("company_id", "run_id", "driver_id");

-- CreateIndex
CREATE INDEX "trip_signature_company_id_trip_id_idx" ON "trip_signature"("company_id", "trip_id");

-- CreateIndex
CREATE UNIQUE INDEX "trip_signature_company_id_id_key" ON "trip_signature"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "membership_company_id_driver_id_key" ON "membership"("company_id", "driver_id");

-- CreateIndex
CREATE INDEX "invitation_company_id_driver_id_idx" ON "invitation"("company_id", "driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "trip_event_company_id_request_id_key" ON "trip_event"("company_id", "request_id");

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_company_id_run_id_fkey" FOREIGN KEY ("company_id", "run_id") REFERENCES "run"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trip_signature" ADD CONSTRAINT "trip_signature_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_signature" ADD CONSTRAINT "trip_signature_company_id_trip_id_fkey" FOREIGN KEY ("company_id", "trip_id") REFERENCES "trip"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

-- A driver works on one run at a time.
CREATE UNIQUE INDEX "driver_shift_one_open" ON "driver_shift"("company_id", "driver_id") WHERE "ended_at" IS NULL;
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_times" CHECK ("ended_at" IS NULL OR "ended_at" >= "started_at");

-- Only drivers are connected to a driver record.
ALTER TABLE "membership" ADD CONSTRAINT "membership_driver_role" CHECK ("driver_id" IS NULL OR "role" = 'DRIVER');

CALL "protect_company_table"('driver_shift');
CALL "protect_company_table"('trip_signature');

-- A signature is never changed.
REVOKE UPDATE, DELETE ON "trip_signature" FROM "armoosa_api";
CREATE TRIGGER "trip_signature_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "trip_signature"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
