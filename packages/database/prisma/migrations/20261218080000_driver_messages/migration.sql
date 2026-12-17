-- CreateTable
CREATE TABLE "driver_message" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "by_driver" BOOLEAN NOT NULL,
    "author_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "request_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),
    "read_by_name" TEXT,

    CONSTRAINT "driver_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "driver_message_company_id_driver_id_id_idx" ON "driver_message"("company_id", "driver_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_message_company_id_driver_id_request_id_key" ON "driver_message"("company_id", "driver_id", "request_id");

-- AddForeignKey
ALTER TABLE "driver_message" ADD CONSTRAINT "driver_message_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_message" ADD CONSTRAINT "driver_message_company_id_driver_id_fkey" FOREIGN KEY ("company_id", "driver_id") REFERENCES "driver"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('driver_message');

-- A sent message stays as it is. Only its reading is added later.
REVOKE UPDATE, DELETE ON "driver_message" FROM "armoosa_api";
GRANT UPDATE ("read_at", "read_by_name") ON "driver_message" TO "armoosa_api";
