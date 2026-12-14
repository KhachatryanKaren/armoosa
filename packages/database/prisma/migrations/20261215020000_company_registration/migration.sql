-- Lets the API create a company when its owner registers.
-- The new row must be the company of the open context, so no other company can be touched.
GRANT INSERT ON "company", "company_settings" TO "armoosa_api";

CREATE POLICY "company_insert" ON "company" FOR INSERT TO "armoosa_api"
  WITH CHECK ("id" = "app_company_id"());
