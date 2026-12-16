-- CreateTable
CREATE TABLE "audit_seal" (
    "company_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "events" INTEGER NOT NULL,
    "seal" TEXT NOT NULL,
    "sealed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_seal_pkey" PRIMARY KEY ("company_id","day")
);

-- AddForeignKey
ALTER TABLE "audit_seal" ADD CONSTRAINT "audit_seal_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('audit_seal');

-- A seal is never changed, like the events it protects.
REVOKE UPDATE, DELETE ON "audit_seal" FROM "armoosa_api";
CREATE TRIGGER "audit_seal_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "audit_seal"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();

-- The daily sealing works without a signed-in person, so it needs to know which companies exist.
-- It gives only their ids. Everything else is read inside each company.
CREATE FUNCTION "company_ids_to_seal"() RETURNS SETOF UUID
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ SELECT "id" FROM public."company" ORDER BY "id" $$;
REVOKE ALL ON FUNCTION "company_ids_to_seal"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "company_ids_to_seal"() TO "armoosa_api";
