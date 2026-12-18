-- AlterTable
ALTER TABLE "driver_message" ADD COLUMN     "event" TEXT,
ADD COLUMN     "pinned_at" TIMESTAMPTZ(3),
ADD COLUMN     "pinned_by_name" TEXT;

-- AlterTable
ALTER TABLE "chat_message" ADD COLUMN     "pinned_at" TIMESTAMPTZ(3),
ADD COLUMN     "pinned_by_name" TEXT;


-- ---------------------------------------------------------------------------
-- Written by hand.
-- ---------------------------------------------------------------------------

-- A pin is an addition, like the reading. The sent message itself still stays as it is.
GRANT UPDATE ("pinned_at", "pinned_by_name") ON "driver_message" TO "armoosa_api";
GRANT UPDATE ("pinned_at", "pinned_by_name") ON "chat_message" TO "armoosa_api";

DROP TRIGGER "chat_message_append_only" ON "chat_message";
CREATE TRIGGER "chat_message_append_only"
  BEFORE UPDATE OF "id", "company_id", "chat_id", "author_id", "author_name", "event", "text",
    "request_id", "created_at" OR DELETE OR TRUNCATE ON "chat_message"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();

-- A conversation has only a few pins, and every opening asks for them.
CREATE INDEX "driver_message_pinned" ON "driver_message"("company_id", "driver_id")
  WHERE "pinned_at" IS NOT NULL;
CREATE INDEX "chat_message_pinned" ON "chat_message"("company_id", "chat_id")
  WHERE "pinned_at" IS NOT NULL;
