-- CreateEnum
CREATE TYPE "RequestPurpose" AS ENUM ('GENERAL', 'LEAVE', 'ATTENDANCE', 'TIMESHEET', 'FORM');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'CHANGES', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ApproverRule" AS ENUM ('LINE_MANAGER', 'DEPARTMENT_HEAD', 'PERSON');

-- CreateEnum
CREATE TYPE "StepState" AS ENUM ('WAITING', 'APPROVED', 'REJECTED', 'CHANGES');

-- CreateEnum
CREATE TYPE "RequestAction" AS ENUM ('SUBMITTED', 'RESUBMITTED', 'APPROVED', 'REJECTED', 'CHANGES', 'ESCALATED', 'REASSIGNED', 'COMMENTED', 'WITHDRAWN');

-- AlterEnum
ALTER TYPE "NotificationTopic" ADD VALUE 'APPROVALS';

-- AlterTable
ALTER TABLE "StoredFile" ADD COLUMN     "requestId" UUID;

-- CreateTable
CREATE TABLE "RequestType" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "purpose" "RequestPurpose" NOT NULL DEFAULT 'GENERAL',
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500) NOT NULL DEFAULT '',
    "needsAmount" BOOLEAN NOT NULL DEFAULT false,
    "confidential" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestStage" (
    "id" UUID NOT NULL,
    "typeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "rule" "ApproverRule" NOT NULL,
    "approverId" UUID,

    CONSTRAINT "RequestStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkRequest" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "purpose" "RequestPurpose" NOT NULL,
    "typeId" UUID,
    "requesterId" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "details" VARCHAR(10000) NOT NULL DEFAULT '',
    "amount" DECIMAL(14,2),
    "currency" "Currency",
    "neededBy" DATE,
    "taskId" UUID,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "approverId" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "waitingSince" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),

    CONSTRAINT "WorkRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestStep" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "approverId" UUID NOT NULL,
    "state" "StepState" NOT NULL DEFAULT 'WAITING',
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),

    CONSTRAINT "RequestStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestEvent" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" "RequestAction" NOT NULL,
    "otherId" UUID,
    "note" VARCHAR(5000) NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delegation" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "delegateId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Delegation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RequestType_organisationId_name_key" ON "RequestType"("organisationId", "name");

-- CreateIndex
CREATE INDEX "RequestStage_approverId_idx" ON "RequestStage"("approverId");

-- CreateIndex
CREATE UNIQUE INDEX "RequestStage_typeId_position_key" ON "RequestStage"("typeId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "WorkRequest_number_key" ON "WorkRequest"("number");

-- CreateIndex
CREATE INDEX "WorkRequest_requesterId_status_idx" ON "WorkRequest"("requesterId", "status");

-- CreateIndex
CREATE INDEX "WorkRequest_approverId_idx" ON "WorkRequest"("approverId");

-- CreateIndex
CREATE INDEX "WorkRequest_typeId_idx" ON "WorkRequest"("typeId");

-- CreateIndex
CREATE INDEX "WorkRequest_taskId_idx" ON "WorkRequest"("taskId");

-- CreateIndex
CREATE INDEX "WorkRequest_status_waitingSince_idx" ON "WorkRequest"("status", "waitingSince");

-- CreateIndex
CREATE INDEX "RequestStep_approverId_idx" ON "RequestStep"("approverId");

-- CreateIndex
CREATE INDEX "RequestStep_decidedById_idx" ON "RequestStep"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "RequestStep_requestId_position_key" ON "RequestStep"("requestId", "position");

-- CreateIndex
CREATE INDEX "RequestEvent_requestId_id_idx" ON "RequestEvent"("requestId", "id");

-- CreateIndex
CREATE INDEX "RequestEvent_actorId_idx" ON "RequestEvent"("actorId");

-- CreateIndex
CREATE INDEX "RequestEvent_otherId_idx" ON "RequestEvent"("otherId");

-- CreateIndex
CREATE INDEX "Delegation_userId_endDate_idx" ON "Delegation"("userId", "endDate");

-- CreateIndex
CREATE INDEX "Delegation_delegateId_endDate_idx" ON "Delegation"("delegateId", "endDate");

-- CreateIndex
CREATE INDEX "StoredFile_requestId_idx" ON "StoredFile"("requestId");

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "WorkRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestType" ADD CONSTRAINT "RequestType_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestStage" ADD CONSTRAINT "RequestStage_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "RequestType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestStage" ADD CONSTRAINT "RequestStage_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRequest" ADD CONSTRAINT "WorkRequest_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "RequestType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRequest" ADD CONSTRAINT "WorkRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRequest" ADD CONSTRAINT "WorkRequest_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRequest" ADD CONSTRAINT "WorkRequest_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestStep" ADD CONSTRAINT "RequestStep_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "WorkRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestStep" ADD CONSTRAINT "RequestStep_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestStep" ADD CONSTRAINT "RequestStep_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestEvent" ADD CONSTRAINT "RequestEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "WorkRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestEvent" ADD CONSTRAINT "RequestEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestEvent" ADD CONSTRAINT "RequestEvent_otherId_fkey" FOREIGN KEY ("otherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delegation" ADD CONSTRAINT "Delegation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delegation" ADD CONSTRAINT "Delegation_delegateId_fkey" FOREIGN KEY ("delegateId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules that Prisma cannot express.
ALTER TABLE "StoredFile" DROP CONSTRAINT "StoredFile_one_place";
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_one_place" CHECK (num_nonnulls("taskId", "reportId", "messageId", "requestId") <= 1);
DROP INDEX "StoredFile_unused";
CREATE INDEX "StoredFile_unused" ON "StoredFile" ("createdAt") WHERE num_nonnulls("taskId", "reportId", "messageId", "requestId") = 0;
ALTER TABLE "RequestStage" ADD CONSTRAINT "RequestStage_person" CHECK (("rule" = 'PERSON') = ("approverId" IS NOT NULL));
-- Nobody decides on what they asked for themselves.
ALTER TABLE "WorkRequest" ADD CONSTRAINT "WorkRequest_not_own" CHECK ("approverId" IS NULL OR "approverId" <> "requesterId");
ALTER TABLE "WorkRequest" ADD CONSTRAINT "WorkRequest_waiting" CHECK ("status" <> 'PENDING' OR "approverId" IS NOT NULL);
ALTER TABLE "WorkRequest" ADD CONSTRAINT "WorkRequest_amount" CHECK (("amount" IS NULL) = ("currency" IS NULL) AND "amount" > 0);
ALTER TABLE "RequestStep" ADD CONSTRAINT "RequestStep_decided" CHECK (("state" = 'WAITING') = ("decidedAt" IS NULL));
ALTER TABLE "Delegation" ADD CONSTRAINT "Delegation_days" CHECK ("endDate" >= "startDate" AND "userId" <> "delegateId");