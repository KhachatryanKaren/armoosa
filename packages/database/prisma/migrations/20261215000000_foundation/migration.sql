-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('OWNER', 'ADMIN', 'EMPLOYEE', 'DRIVER');

-- CreateEnum
CREATE TYPE "CompanyStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "DistanceUnit" AS ENUM ('MILE', 'KILOMETER');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'READ');

-- CreateTable
CREATE TABLE "app_user" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "app_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "previous_token_hash" TEXT,
    "rotated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "ip" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "CompanyStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_settings" (
    "company_id" UUID NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'America/Los_Angeles',
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "distance_unit" "DistanceUnit" NOT NULL DEFAULT 'MILE',
    "service_states" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pickup_window_minutes" INTEGER NOT NULL DEFAULT 15,
    "dwell_minutes" INTEGER NOT NULL DEFAULT 15,
    "will_call_expiry_hours" INTEGER NOT NULL DEFAULT 6,
    "late_cancel_hours" INTEGER NOT NULL DEFAULT 24,
    "on_time_tolerance_minutes" INTEGER NOT NULL DEFAULT 15,
    "no_show_wait_minutes" INTEGER NOT NULL DEFAULT 5,
    "allow_finished_trip_correction" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "company_settings_pkey" PRIMARY KEY ("company_id")
);

-- CreateTable
CREATE TABLE "membership" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitation" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "token_hash" TEXT NOT NULL,
    "invited_by_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "actor_id" UUID,
    "actor_name" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "ip" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_user_email_key" ON "app_user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_hash_key" ON "session"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "session_previous_token_hash_key" ON "session"("previous_token_hash");

-- CreateIndex
CREATE INDEX "session_user_id_idx" ON "session"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "company_slug_key" ON "company"("slug");

-- CreateIndex
CREATE INDEX "membership_user_id_idx" ON "membership"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "membership_company_id_user_id_key" ON "membership"("company_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "invitation_token_hash_key" ON "invitation"("token_hash");

-- CreateIndex
CREATE INDEX "invitation_company_id_created_at_idx" ON "invitation"("company_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_event_company_id_created_at_idx" ON "audit_event"("company_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_event_company_id_entity_type_entity_id_idx" ON "audit_event"("company_id", "entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Written by hand from here: value checks, limited role, row-level security.
-- ---------------------------------------------------------------------------

ALTER TABLE "app_user" ADD CONSTRAINT "app_user_email_lowercase" CHECK ("email" = lower("email"));
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_email_lowercase" CHECK ("email" = lower("email"));
ALTER TABLE "company" ADD CONSTRAINT "company_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_not_negative" CHECK (
  "pickup_window_minutes" >= 0 AND "dwell_minutes" >= 0 AND "will_call_expiry_hours" > 0
  AND "late_cancel_hours" >= 0 AND "on_time_tolerance_minutes" >= 0 AND "no_show_wait_minutes" >= 0
);

-- The API works as this role inside every transaction. It cannot log in by itself.
-- Roles belong to the whole server, so it can already exist.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'armoosa_api') THEN
    CREATE ROLE "armoosa_api" NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
GRANT "armoosa_api" TO CURRENT_USER WITH SET TRUE;
GRANT USAGE ON SCHEMA "public" TO "armoosa_api";

-- Who is asking. Set for one transaction only; an empty value matches nothing.
CREATE FUNCTION "app_company_id"() RETURNS UUID LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.company_id', true), '')::uuid $$;
CREATE FUNCTION "app_user_id"() RETURNS UUID LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION "app_email"() RETURNS TEXT LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.email', true), '') $$;
CREATE FUNCTION "app_token_hash"() RETURNS TEXT LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.token_hash', true), '') $$;

ALTER TABLE "app_user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "company" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "company_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_event" ENABLE ROW LEVEL SECURITY;

-- No DELETE on people, companies and invitations: they are disabled or revoked.
GRANT SELECT, INSERT, UPDATE ON "app_user" TO "armoosa_api";
GRANT SELECT, INSERT, UPDATE, DELETE ON "session" TO "armoosa_api";
GRANT SELECT, UPDATE ON "company", "company_settings" TO "armoosa_api";
GRANT SELECT, INSERT, UPDATE, DELETE ON "membership" TO "armoosa_api";
GRANT SELECT, INSERT, UPDATE ON "invitation" TO "armoosa_api";
GRANT SELECT, INSERT ON "audit_event" TO "armoosa_api";

-- A person sees themselves, colleagues in the open company, and one exact email at sign-in.
CREATE POLICY "user_select" ON "app_user" FOR SELECT TO "armoosa_api" USING (
  "id" = "app_user_id"() OR "email" = "app_email"()
  OR EXISTS (
    SELECT FROM "membership" m
    WHERE m."user_id" = "app_user"."id" AND m."company_id" = "app_company_id"()
  )
);
CREATE POLICY "user_insert" ON "app_user" FOR INSERT TO "armoosa_api"
  WITH CHECK ("email" = "app_email"());
CREATE POLICY "user_update" ON "app_user" FOR UPDATE TO "armoosa_api"
  USING ("id" = "app_user_id"()) WITH CHECK ("id" = "app_user_id"());

CREATE POLICY "session_select" ON "session" FOR SELECT TO "armoosa_api" USING (
  "user_id" = "app_user_id"() OR "token_hash" = "app_token_hash"()
  OR "previous_token_hash" = "app_token_hash"()
);
CREATE POLICY "session_write" ON "session" FOR ALL TO "armoosa_api"
  USING ("user_id" = "app_user_id"()) WITH CHECK ("user_id" = "app_user_id"());

CREATE POLICY "company_select" ON "company" FOR SELECT TO "armoosa_api" USING (
  "id" = "app_company_id"()
  OR EXISTS (
    SELECT FROM "membership" m
    WHERE m."company_id" = "company"."id" AND m."user_id" = "app_user_id"()
  )
);
CREATE POLICY "company_update" ON "company" FOR UPDATE TO "armoosa_api"
  USING ("id" = "app_company_id"()) WITH CHECK ("id" = "app_company_id"());

-- A person needs the timezone and units of their companies before one is opened.
CREATE POLICY "company_settings_select" ON "company_settings" FOR SELECT TO "armoosa_api" USING (
  EXISTS (
    SELECT FROM "membership" m
    WHERE m."company_id" = "company_settings"."company_id" AND m."user_id" = "app_user_id"()
  )
);
CREATE POLICY "company_settings_all" ON "company_settings" FOR ALL TO "armoosa_api"
  USING ("company_id" = "app_company_id"()) WITH CHECK ("company_id" = "app_company_id"());

CREATE POLICY "membership_select" ON "membership" FOR SELECT TO "armoosa_api"
  USING ("company_id" = "app_company_id"() OR "user_id" = "app_user_id"());
CREATE POLICY "membership_write" ON "membership" FOR ALL TO "armoosa_api"
  USING ("company_id" = "app_company_id"()) WITH CHECK ("company_id" = "app_company_id"());

CREATE POLICY "invitation_select" ON "invitation" FOR SELECT TO "armoosa_api"
  USING ("company_id" = "app_company_id"() OR "token_hash" = "app_token_hash"());
CREATE POLICY "invitation_write" ON "invitation" FOR ALL TO "armoosa_api"
  USING ("company_id" = "app_company_id"()) WITH CHECK ("company_id" = "app_company_id"());

CREATE POLICY "audit_event_select" ON "audit_event" FOR SELECT TO "armoosa_api"
  USING ("company_id" = "app_company_id"());
CREATE POLICY "audit_event_insert" ON "audit_event" FOR INSERT TO "armoosa_api"
  WITH CHECK ("company_id" = "app_company_id"());

-- The history cannot be changed by anyone, including the table owner.
CREATE FUNCTION "refuse_change"() RETURNS TRIGGER LANGUAGE plpgsql
  AS $$ BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
CREATE TRIGGER "audit_event_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "audit_event"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
