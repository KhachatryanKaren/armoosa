-- AlterTable
ALTER TABLE "app_user" ADD COLUMN     "two_step_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "two_step_required" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "two_step" (
    "user_id" UUID NOT NULL,
    "secret" TEXT NOT NULL,
    "last_step" INTEGER NOT NULL DEFAULT 0,
    "wrong_codes" INTEGER NOT NULL DEFAULT 0,
    "blocked_until" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "two_step_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "recovery_code" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recovery_code_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recovery_code_user_id_code_hash_key" ON "recovery_code"("user_id", "code_hash");

-- AddForeignKey
ALTER TABLE "two_step" ADD CONSTRAINT "two_step_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recovery_code" ADD CONSTRAINT "recovery_code_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

ALTER TABLE "two_step" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recovery_code" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "two_step" TO "armoosa_api";
GRANT SELECT, INSERT, DELETE ON "recovery_code" TO "armoosa_api";

-- Only the person, also inside a company.
CREATE POLICY "two_step_own" ON "two_step" FOR ALL TO "armoosa_api"
  USING ("user_id" = "app_user_id"()) WITH CHECK ("user_id" = "app_user_id"());
CREATE POLICY "recovery_code_own" ON "recovery_code" FOR ALL TO "armoosa_api"
  USING ("user_id" = "app_user_id"()) WITH CHECK ("user_id" = "app_user_id"());
