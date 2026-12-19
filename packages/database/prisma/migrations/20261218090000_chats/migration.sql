-- CreateTable
CREATE TABLE "chat" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT,
    "pair" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_member" (
    "company_id" UUID NOT NULL,
    "chat_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "since" TIMESTAMPTZ(3) NOT NULL,
    "read_id" UUID,

    CONSTRAINT "chat_member_pkey" PRIMARY KEY ("company_id","chat_id","user_id")
);

-- CreateTable
CREATE TABLE "chat_message" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "chat_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "event" TEXT,
    "text" TEXT NOT NULL,
    "request_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chat_company_id_id_key" ON "chat"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "chat_company_id_pair_key" ON "chat"("company_id", "pair");

-- CreateIndex
CREATE INDEX "chat_member_company_id_user_id_idx" ON "chat_member"("company_id", "user_id");

-- CreateIndex
CREATE INDEX "chat_message_company_id_chat_id_id_idx" ON "chat_message"("company_id", "chat_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "chat_message_company_id_chat_id_request_id_key" ON "chat_message"("company_id", "chat_id", "request_id");

-- AddForeignKey
ALTER TABLE "chat" ADD CONSTRAINT "chat_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_member" ADD CONSTRAINT "chat_member_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_member" ADD CONSTRAINT "chat_member_company_id_chat_id_fkey" FOREIGN KEY ("company_id", "chat_id") REFERENCES "chat"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chat_member" ADD CONSTRAINT "chat_member_company_id_user_id_fkey" FOREIGN KEY ("company_id", "user_id") REFERENCES "membership"("company_id", "user_id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chat_message" ADD CONSTRAINT "chat_message_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message" ADD CONSTRAINT "chat_message_company_id_chat_id_fkey" FOREIGN KEY ("company_id", "chat_id") REFERENCES "chat"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;



-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

CALL "protect_company_table"('chat');
CALL "protect_company_table"('chat_member');
CALL "protect_company_table"('chat_message');

ALTER TABLE "chat" ADD CONSTRAINT "chat_kind" CHECK (("name" IS NULL) <> ("pair" IS NULL));

REVOKE UPDATE, DELETE ON "chat" FROM "armoosa_api";
GRANT UPDATE ("name") ON "chat" TO "armoosa_api";

-- A sent message stays as it is.
REVOKE UPDATE, DELETE ON "chat_message" FROM "armoosa_api";
CREATE TRIGGER "chat_message_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "chat_message"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
