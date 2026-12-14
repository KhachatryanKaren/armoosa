-- CreateTable
CREATE TABLE "level_of_service" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "position_type" TEXT NOT NULL,
    "capacity_units" INTEGER NOT NULL,
    "requires_lift" BOOLEAN NOT NULL,
    "requires_attendant" BOOLEAN NOT NULL,
    "max_weight_lb" INTEGER,
    "sort_order" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "level_of_service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "no_show_reason" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "billable" BOOLEAN NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "no_show_reason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "street" TEXT,
    "unit" TEXT,
    "city" TEXT,
    "state" TEXT,
    "zip" TEXT,
    "phone" TEXT,
    "contact" TEXT,
    "hours" TEXT,
    "stop_minutes" INTEGER,
    "claim_letter" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "facility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "garage" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "street" TEXT,
    "unit" TEXT,
    "city" TEXT,
    "state" TEXT,
    "zip" TEXT,
    "spaces" INTEGER,
    "phone" TEXT,
    "contact" TEXT,
    "hours" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "garage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_group" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicle_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "fleet_number" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "make" TEXT,
    "model" TEXT,
    "year" INTEGER,
    "vin" TEXT,
    "ambulatory_seats" INTEGER NOT NULL,
    "wheelchair_positions" INTEGER NOT NULL,
    "stretcher_positions" INTEGER NOT NULL,
    "has_lift" BOOLEAN NOT NULL,
    "odometer" INTEGER,
    "fuel_type" TEXT NOT NULL,
    "insurance_expires_on" DATE,
    "registration_expires_on" DATE,
    "inspection_due_on" DATE,
    "notes" TEXT,
    "status" TEXT NOT NULL,
    "group_id" UUID,
    "garage_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_configuration" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "ambulatory_seats" INTEGER NOT NULL,
    "wheelchair_positions" INTEGER NOT NULL,
    "stretcher_positions" INTEGER NOT NULL,
    "max_occupancy" INTEGER NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicle_configuration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "employee_number" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "hired_on" DATE,
    "license_number" TEXT,
    "license_class" TEXT,
    "license_expires_on" DATE,
    "urgent_button" BOOLEAN NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL,
    "home_garage_id" UUID,
    "usual_vehicle_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "driver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_credential" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "reference" TEXT,
    "issued_by" TEXT,
    "issued_on" DATE,
    "expires_on" DATE NOT NULL,
    "notes" TEXT,
    "driver_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "driver_credential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_schedule" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "base_fare" DECIMAL(10,2) NOT NULL,
    "per_loaded_mile" DECIMAL(10,2) NOT NULL,
    "per_deadhead_mile" DECIMAL(10,2) NOT NULL,
    "minimum_fare" DECIMAL(10,2) NOT NULL,
    "free_wait_minutes" INTEGER NOT NULL,
    "per_wait_minute" DECIMAL(10,2) NOT NULL,
    "no_show_fee" DECIMAL(10,2) NOT NULL,
    "late_cancel_fee" DECIMAL(10,2) NOT NULL,
    "escort_fee" DECIMAL(10,2) NOT NULL,
    "base_code" TEXT,
    "mileage_code" TEXT,
    "wait_code" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rate_schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payer" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payer_identifier" TEXT,
    "requires_authorization" BOOLEAN NOT NULL,
    "contact" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "pays_no_show" BOOLEAN NOT NULL,
    "no_show_min_wait_minutes" INTEGER,
    "no_show_wait_from" TEXT NOT NULL,
    "no_show_late_grace_minutes" INTEGER NOT NULL,
    "no_show_evidence" TEXT NOT NULL,
    "no_show_without_arrival" TEXT NOT NULL,
    "billing_notes" TEXT,
    "status" TEXT NOT NULL,
    "rate_schedule_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "first_name" TEXT NOT NULL,
    "middle_name" TEXT,
    "last_name" TEXT NOT NULL,
    "member_number" TEXT,
    "birth_date" DATE,
    "sex" TEXT NOT NULL,
    "language" TEXT,
    "phone" TEXT,
    "mobile" TEXT,
    "street" TEXT,
    "unit" TEXT,
    "city" TEXT,
    "state" TEXT,
    "zip" TEXT,
    "mailing_address" TEXT,
    "weight_lb" INTEGER,
    "requires_attendant" BOOLEAN NOT NULL,
    "escorts" INTEGER NOT NULL,
    "care_attendants" INTEGER NOT NULL,
    "mobility_notes" TEXT,
    "policy_number" TEXT,
    "alert" TEXT,
    "private_comment" TEXT,
    "medical_notes" TEXT,
    "status" TEXT NOT NULL,
    "level_of_service_id" UUID,
    "home_facility_id" UUID,
    "payer_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authorization" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE NOT NULL,
    "trips_authorized" INTEGER,
    "diagnosis_codes" TEXT,
    "notes" TEXT,
    "member_id" UUID NOT NULL,
    "payer_id" UUID NOT NULL,
    "level_of_service_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "authorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "done_on" DATE NOT NULL,
    "service" TEXT NOT NULL,
    "odometer" INTEGER,
    "cost" DECIMAL(10,2),
    "vendor" TEXT,
    "next_due_on" DATE,
    "next_due_odometer" INTEGER,
    "notes" TEXT,
    "vehicle_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "maintenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "filled_on" DATE NOT NULL,
    "gallons" DECIMAL(9,3) NOT NULL,
    "cost" DECIMAL(10,2) NOT NULL,
    "odometer" INTEGER,
    "station" TEXT,
    "notes" TEXT,
    "vehicle_id" UUID NOT NULL,
    "driver_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fuel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "happened_on" DATE NOT NULL,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "action_taken" TEXT,
    "reported_to" TEXT,
    "status" TEXT NOT NULL,
    "vehicle_id" UUID,
    "driver_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "spent_on" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "vendor" TEXT,
    "notes" TEXT,
    "vehicle_id" UUID,
    "driver_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "expense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "level_of_service_company_id_id_key" ON "level_of_service"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "level_of_service_company_id_name_key" ON "level_of_service"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "no_show_reason_company_id_id_key" ON "no_show_reason"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "no_show_reason_company_id_code_key" ON "no_show_reason"("company_id", "code");

-- CreateIndex
CREATE INDEX "facility_company_id_name_idx" ON "facility"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "facility_company_id_id_key" ON "facility"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "garage_company_id_id_key" ON "garage"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "garage_company_id_name_key" ON "garage"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_group_company_id_id_key" ON "vehicle_group"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_group_company_id_name_key" ON "vehicle_group"("company_id", "name");

-- CreateIndex
CREATE INDEX "vehicle_company_id_group_id_idx" ON "vehicle"("company_id", "group_id");

-- CreateIndex
CREATE INDEX "vehicle_company_id_garage_id_idx" ON "vehicle"("company_id", "garage_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_company_id_id_key" ON "vehicle"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_company_id_fleet_number_key" ON "vehicle"("company_id", "fleet_number");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_company_id_plate_key" ON "vehicle"("company_id", "plate");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_configuration_company_id_id_key" ON "vehicle_configuration"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_configuration_company_id_vehicle_id_name_key" ON "vehicle_configuration"("company_id", "vehicle_id", "name");

-- CreateIndex
CREATE INDEX "driver_company_id_last_name_idx" ON "driver"("company_id", "last_name");

-- CreateIndex
CREATE INDEX "driver_company_id_home_garage_id_idx" ON "driver"("company_id", "home_garage_id");

-- CreateIndex
CREATE INDEX "driver_company_id_usual_vehicle_id_idx" ON "driver"("company_id", "usual_vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_company_id_id_key" ON "driver"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_company_id_employee_number_key" ON "driver"("company_id", "employee_number");

-- CreateIndex
CREATE INDEX "driver_credential_company_id_expires_on_idx" ON "driver_credential"("company_id", "expires_on");

-- CreateIndex
CREATE INDEX "driver_credential_company_id_driver_id_idx" ON "driver_credential"("company_id", "driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_credential_company_id_id_key" ON "driver_credential"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "rate_schedule_company_id_id_key" ON "rate_schedule"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "rate_schedule_company_id_name_key" ON "rate_schedule"("company_id", "name");

-- CreateIndex
CREATE INDEX "payer_company_id_rate_schedule_id_idx" ON "payer"("company_id", "rate_schedule_id");

-- CreateIndex
CREATE UNIQUE INDEX "payer_company_id_id_key" ON "payer"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payer_company_id_name_key" ON "payer"("company_id", "name");

-- CreateIndex
CREATE INDEX "member_company_id_last_name_idx" ON "member"("company_id", "last_name");

-- CreateIndex
CREATE INDEX "member_company_id_member_number_idx" ON "member"("company_id", "member_number");

-- CreateIndex
CREATE INDEX "member_company_id_level_of_service_id_idx" ON "member"("company_id", "level_of_service_id");

-- CreateIndex
CREATE INDEX "member_company_id_home_facility_id_idx" ON "member"("company_id", "home_facility_id");

-- CreateIndex
CREATE INDEX "member_company_id_payer_id_idx" ON "member"("company_id", "payer_id");

-- CreateIndex
CREATE UNIQUE INDEX "member_company_id_id_key" ON "member"("company_id", "id");

-- CreateIndex
CREATE INDEX "authorization_company_id_member_id_idx" ON "authorization"("company_id", "member_id");

-- CreateIndex
CREATE INDEX "authorization_company_id_level_of_service_id_idx" ON "authorization"("company_id", "level_of_service_id");

-- CreateIndex
CREATE UNIQUE INDEX "authorization_company_id_id_key" ON "authorization"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "authorization_company_id_payer_id_number_key" ON "authorization"("company_id", "payer_id", "number");

-- CreateIndex
CREATE INDEX "maintenance_company_id_done_on_idx" ON "maintenance"("company_id", "done_on");

-- CreateIndex
CREATE INDEX "maintenance_company_id_vehicle_id_idx" ON "maintenance"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_company_id_id_key" ON "maintenance"("company_id", "id");

-- CreateIndex
CREATE INDEX "fuel_company_id_filled_on_idx" ON "fuel"("company_id", "filled_on");

-- CreateIndex
CREATE INDEX "fuel_company_id_vehicle_id_idx" ON "fuel"("company_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "fuel_company_id_driver_id_idx" ON "fuel"("company_id", "driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_company_id_id_key" ON "fuel"("company_id", "id");

-- CreateIndex
CREATE INDEX "incident_company_id_happened_on_idx" ON "incident"("company_id", "happened_on");

-- CreateIndex
CREATE INDEX "incident_company_id_vehicle_id_idx" ON "incident"("company_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "incident_company_id_driver_id_idx" ON "incident"("company_id", "driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "incident_company_id_id_key" ON "incident"("company_id", "id");

-- CreateIndex
CREATE INDEX "expense_company_id_spent_on_idx" ON "expense"("company_id", "spent_on");

-- CreateIndex
CREATE INDEX "expense_company_id_vehicle_id_idx" ON "expense"("company_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "expense_company_id_driver_id_idx" ON "expense"("company_id", "driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_company_id_id_key" ON "expense"("company_id", "id");

-- AddForeignKey
ALTER TABLE "level_of_service" ADD CONSTRAINT "level_of_service_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "no_show_reason" ADD CONSTRAINT "no_show_reason_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility" ADD CONSTRAINT "facility_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garage" ADD CONSTRAINT "garage_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_group" ADD CONSTRAINT "vehicle_group_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_company_id_group_id_fkey" FOREIGN KEY ("company_id", "group_id") REFERENCES "vehicle_group"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_company_id_garage_id_fkey" FOREIGN KEY ("company_id", "garage_id") REFERENCES "garage"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_configuration" ADD CONSTRAINT "vehicle_configuration_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_configuration" ADD CONSTRAINT "vehicle_configuration_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver" ADD CONSTRAINT "driver_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver" ADD CONSTRAINT "driver_company_id_home_garage_id_fkey" FOREIGN KEY ("company_id", "home_garage_id") REFERENCES "garage"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver" ADD CONSTRAINT "driver_company_id_usual_vehicle_id_fkey" FOREIGN KEY ("company_id", "usual_vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver_credential" ADD CONSTRAINT "driver_credential_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_credential" ADD CONSTRAINT "driver_credential_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rate_schedule" ADD CONSTRAINT "rate_schedule_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payer" ADD CONSTRAINT "payer_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payer" ADD CONSTRAINT "payer_company_id_rate_schedule_id_fkey" FOREIGN KEY ("company_id", "rate_schedule_id") REFERENCES "rate_schedule"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_company_id_level_of_service_id_fkey" FOREIGN KEY ("company_id", "level_of_service_id") REFERENCES "level_of_service"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_company_id_home_facility_id_fkey" FOREIGN KEY ("company_id", "home_facility_id") REFERENCES "facility"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_company_id_payer_id_fkey" FOREIGN KEY ("company_id", "payer_id") REFERENCES "payer"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "authorization" ADD CONSTRAINT "authorization_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "authorization" ADD CONSTRAINT "authorization_company_id_member_id_fkey" FOREIGN KEY ("company_id", "member_id") REFERENCES "member"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "authorization" ADD CONSTRAINT "authorization_company_id_payer_id_fkey" FOREIGN KEY ("company_id", "payer_id") REFERENCES "payer"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "authorization" ADD CONSTRAINT "authorization_company_id_level_of_service_id_fkey" FOREIGN KEY ("company_id", "level_of_service_id") REFERENCES "level_of_service"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fuel" ADD CONSTRAINT "fuel_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel" ADD CONSTRAINT "fuel_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fuel" ADD CONSTRAINT "fuel_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense" ADD CONSTRAINT "expense_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense" ADD CONSTRAINT "expense_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense" ADD CONSTRAINT "expense_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand: every table belongs to one company.
-- ---------------------------------------------------------------------------

-- Protects a table so that the API reaches only rows of the open company.
CREATE PROCEDURE "protect_company_table"(table_name REGCLASS) LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', table_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO "armoosa_api"', table_name);
  EXECUTE format(
    'CREATE POLICY "company_rows" ON %s FOR ALL TO "armoosa_api"
       USING ("company_id" = "app_company_id"()) WITH CHECK ("company_id" = "app_company_id"())',
    table_name
  );
END
$$;

CALL "protect_company_table"('level_of_service');
CALL "protect_company_table"('no_show_reason');
CALL "protect_company_table"('facility');
CALL "protect_company_table"('garage');
CALL "protect_company_table"('vehicle_group');
CALL "protect_company_table"('vehicle');
CALL "protect_company_table"('vehicle_configuration');
CALL "protect_company_table"('driver');
CALL "protect_company_table"('driver_credential');
CALL "protect_company_table"('rate_schedule');
CALL "protect_company_table"('payer');
CALL "protect_company_table"('member');
CALL "protect_company_table"('authorization');
CALL "protect_company_table"('maintenance');
CALL "protect_company_table"('fuel');
CALL "protect_company_table"('incident');
CALL "protect_company_table"('expense');
