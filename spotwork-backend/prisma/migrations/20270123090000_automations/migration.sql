-- CreateEnum
CREATE TYPE "AutomationState" AS ENUM ('WAITING', 'DONE', 'SKIPPED', 'FAILED');

-- AlterTable. The default is written by hand: PrismaService says in each transaction of an automation which one it is.
ALTER TABLE "TaskComment" ADD COLUMN     "automation" VARCHAR(80) DEFAULT NULLIF(current_setting('spotwork.automation'::text, true), ''::text);

-- AlterTable
ALTER TABLE "TaskActivity" ADD COLUMN     "automation" VARCHAR(80) DEFAULT NULLIF(current_setting('spotwork.automation'::text, true), ''::text);

-- CreateTable
CREATE TABLE "Automation" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "trigger" JSONB NOT NULL,
    "conditions" JSONB NOT NULL,
    "actions" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "enabledAt" TIMESTAMPTZ(3),
    "failures" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Automation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationRun" (
    "id" UUID NOT NULL,
    "automationId" UUID NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "taskId" UUID,
    "milestoneId" UUID,
    "requestId" UUID,
    "depth" INTEGER NOT NULL DEFAULT 1,
    "state" "AutomationState" NOT NULL DEFAULT 'WAITING',
    "steps" VARCHAR(300)[],
    "error" VARCHAR(300) NOT NULL DEFAULT '',
    "tries" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMPTZ(3),

    CONSTRAINT "AutomationRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Automation_projectId_idx" ON "Automation"("projectId");

-- CreateIndex
CREATE INDEX "Automation_ownerId_idx" ON "Automation"("ownerId");

-- CreateIndex
CREATE INDEX "Automation_kind_idx" ON "Automation"("kind");

-- CreateIndex
CREATE INDEX "AutomationRun_automationId_id_idx" ON "AutomationRun"("automationId", "id");

-- CreateIndex
CREATE INDEX "AutomationRun_state_nextAt_idx" ON "AutomationRun"("state", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRun_automationId_key_key" ON "AutomationRun"("automationId", "key");

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
