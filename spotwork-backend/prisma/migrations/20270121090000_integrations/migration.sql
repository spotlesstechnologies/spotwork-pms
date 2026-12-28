-- CreateEnum
CREATE TYPE "DeliveryState" AS ENUM ('WAITING', 'DELIVERED', 'FAILED');

-- CreateEnum
CREATE TYPE "CodeHost" AS ENUM ('GITHUB', 'GITLAB');

-- CreateEnum
CREATE TYPE "CodeKind" AS ENUM ('COMMIT', 'CHANGE');

-- CreateTable
CREATE TABLE "WorkEvent" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "projectId" UUID,
    "taskId" UUID,
    "requestId" UUID,
    "actorId" UUID,
    "from" VARCHAR(500),
    "to" VARCHAR(500),
    "depth" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handledAt" TIMESTAMPTZ(3),

    CONSTRAINT "WorkEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Webhook" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "projectId" UUID,
    "name" VARCHAR(80) NOT NULL,
    "url" VARCHAR(1000) NOT NULL,
    "secretVersion" INTEGER NOT NULL DEFAULT 1,
    "events" TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Webhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookDelivery" (
    "id" UUID NOT NULL,
    "webhookId" UUID NOT NULL,
    "event" VARCHAR(40) NOT NULL,
    "body" JSONB NOT NULL,
    "state" "DeliveryState" NOT NULL DEFAULT 'WAITING',
    "tries" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" INTEGER,
    "error" VARCHAR(300) NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMPTZ(3),

    CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "start" VARCHAR(12) NOT NULL,
    "hash" CHAR(64) NOT NULL,
    "readOnly" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "lastUsedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CodeConnection" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "host" "CodeHost" NOT NULL,
    "secretVersion" INTEGER NOT NULL DEFAULT 1,
    "repository" VARCHAR(200),
    "firstAt" TIMESTAMPTZ(3),
    "lastAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CodeConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CodeLink" (
    "id" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "kind" "CodeKind" NOT NULL,
    "ref" VARCHAR(64) NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "url" VARCHAR(1000) NOT NULL,
    "author" VARCHAR(120) NOT NULL DEFAULT '',
    "state" VARCHAR(20) NOT NULL DEFAULT '',
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CodeLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarFeed" (
    "userId" UUID NOT NULL,
    "hash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CalendarFeed_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "WorkEvent_createdAt_idx" ON "WorkEvent"("createdAt");

-- CreateIndex
CREATE INDEX "Webhook_organisationId_idx" ON "Webhook"("organisationId");

-- CreateIndex
CREATE INDEX "Webhook_projectId_idx" ON "Webhook"("projectId");

-- CreateIndex
CREATE INDEX "WebhookDelivery_webhookId_id_idx" ON "WebhookDelivery"("webhookId", "id");

-- CreateIndex
CREATE INDEX "WebhookDelivery_state_nextAt_idx" ON "WebhookDelivery"("state", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_hash_key" ON "ApiKey"("hash");

-- CreateIndex
CREATE INDEX "ApiKey_userId_idx" ON "ApiKey"("userId");

-- CreateIndex
CREATE INDEX "CodeConnection_projectId_idx" ON "CodeConnection"("projectId");

-- CreateIndex
CREATE INDEX "CodeLink_connectionId_idx" ON "CodeLink"("connectionId");

-- CreateIndex
CREATE UNIQUE INDEX "CodeLink_taskId_connectionId_kind_ref_key" ON "CodeLink"("taskId", "connectionId", "kind", "ref");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarFeed_hash_key" ON "CalendarFeed"("hash");

-- AddForeignKey
ALTER TABLE "Webhook" ADD CONSTRAINT "Webhook_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Webhook" ADD CONSTRAINT "Webhook_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_webhookId_fkey" FOREIGN KEY ("webhookId") REFERENCES "Webhook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodeConnection" ADD CONSTRAINT "CodeConnection_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodeLink" ADD CONSTRAINT "CodeLink_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "CodeConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodeLink" ADD CONSTRAINT "CodeLink_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarFeed" ADD CONSTRAINT "CalendarFeed_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Written by hand from here on.

-- An automation sets spotwork.depth in its transaction, so that automations cannot set each other off for ever.
CREATE FUNCTION work_event_depth() RETURNS integer LANGUAGE sql STABLE AS $$ SELECT COALESCE(NULLIF(current_setting('spotwork.depth', true), ''), '0')::int $$;

CREATE FUNCTION work_event_from_task() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "WorkEvent" ("id", "kind", "projectId", "taskId", "actorId", "from", "to", "depth")
  SELECT uuidv7(), 'task.' || NEW."field", t."projectId", t."id", NEW."actorId", NEW."from", NEW."to", work_event_depth() FROM "Task" t WHERE t."id" = NEW."taskId";
  RETURN NULL;
END $$;
CREATE TRIGGER "TaskActivity_work_event" AFTER INSERT ON "TaskActivity" FOR EACH ROW EXECUTE FUNCTION work_event_from_task();

CREATE FUNCTION work_event_from_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "WorkEvent" ("id", "kind", "projectId", "actorId", "to", "depth") VALUES (uuidv7(), 'project.update', NEW."projectId", NEW."authorId", NEW."health"::text, work_event_depth());
  RETURN NULL;
END $$;
CREATE TRIGGER "ProjectUpdate_work_event" AFTER INSERT ON "ProjectUpdate" FOR EACH ROW EXECUTE FUNCTION work_event_from_update();

CREATE FUNCTION work_event_from_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "WorkEvent" ("id", "kind", "requestId", "actorId", "to", "depth") VALUES (uuidv7(), 'request.' || lower(NEW."action"::text), NEW."requestId", NEW."actorId", NULL, work_event_depth());
  RETURN NULL;
END $$;
CREATE TRIGGER "RequestEvent_work_event" AFTER INSERT ON "RequestEvent" FOR EACH ROW EXECUTE FUNCTION work_event_from_request();

CREATE INDEX "WorkEvent_waiting" ON "WorkEvent" ("id") WHERE "handledAt" IS NULL;
ALTER TABLE "CodeConnection" ADD CONSTRAINT "CodeConnection_connected" CHECK (("firstAt" IS NULL) = ("repository" IS NULL));
