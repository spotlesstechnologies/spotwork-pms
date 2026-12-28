-- CreateEnum
CREATE TYPE "GoalLevel" AS ENUM ('COMPANY', 'DEPARTMENT', 'TEAM', 'PERSON');

-- CreateEnum
CREATE TYPE "GoalOutcome" AS ENUM ('MET', 'PARTLY', 'MISSED', 'DROPPED');

-- CreateEnum
CREATE TYPE "KpiCadence" AS ENUM ('WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "ReviewState" AS ENUM ('OPEN', 'SHARED', 'ACKNOWLEDGED');

-- CreateEnum
CREATE TYPE "ReviewSummary" AS ENUM ('ABOVE', 'MEETS', 'BELOW');

-- AlterEnum
ALTER TYPE "NotificationTopic" ADD VALUE 'GOALS';

-- CreateTable
CREATE TABLE "Objective" (
    "id" UUID NOT NULL,
    "level" "GoalLevel" NOT NULL,
    "organisationId" UUID NOT NULL,
    "departmentId" UUID,
    "teamId" UUID,
    "personId" UUID,
    "ownerId" UUID,
    "parentId" UUID,
    "title" VARCHAR(200) NOT NULL,
    "why" VARCHAR(2000) NOT NULL DEFAULT '',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "outcome" "GoalOutcome",
    "closingNote" VARCHAR(2000) NOT NULL DEFAULT '',
    "closedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Objective_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeyResult" (
    "id" UUID NOT NULL,
    "objectiveId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "unit" VARCHAR(20) NOT NULL DEFAULT '',
    "start" DECIMAL(14,2) NOT NULL,
    "target" DECIMAL(14,2) NOT NULL,
    "current" DECIMAL(14,2) NOT NULL,
    "projectId" UUID,

    CONSTRAINT "KeyResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckIn" (
    "id" UUID NOT NULL,
    "keyResultId" UUID NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "note" VARCHAR(1000) NOT NULL DEFAULT '',
    "authorId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Kpi" (
    "id" UUID NOT NULL,
    "level" "GoalLevel" NOT NULL,
    "organisationId" UUID NOT NULL,
    "departmentId" UUID,
    "teamId" UUID,
    "personId" UUID,
    "ownerId" UUID,
    "name" VARCHAR(120) NOT NULL,
    "about" VARCHAR(500) NOT NULL DEFAULT '',
    "unit" VARCHAR(20) NOT NULL DEFAULT '',
    "cadence" "KpiCadence" NOT NULL,
    "target" DECIMAL(14,2) NOT NULL,
    "lowerIsBetter" BOOLEAN NOT NULL DEFAULT false,
    "metric" VARCHAR(40),
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Kpi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiValue" (
    "kpiId" UUID NOT NULL,
    "start" DATE NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "note" VARCHAR(300) NOT NULL DEFAULT '',
    "byId" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "KpiValue_pkey" PRIMARY KEY ("kpiId","start")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" UUID NOT NULL,
    "fromId" UUID,
    "toId" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "public" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceReview" (
    "id" UUID NOT NULL,
    "personId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "state" "ReviewState" NOT NULL DEFAULT 'OPEN',
    "selfText" VARCHAR(5000) NOT NULL DEFAULT '',
    "selfSentAt" TIMESTAMPTZ(3),
    "quality" VARCHAR(5000) NOT NULL DEFAULT '',
    "context" VARCHAR(5000) NOT NULL DEFAULT '',
    "strengths" VARCHAR(5000) NOT NULL DEFAULT '',
    "growth" VARCHAR(5000) NOT NULL DEFAULT '',
    "summary" "ReviewSummary",
    "facts" JSONB,
    "sharedAt" TIMESTAMPTZ(3),
    "reply" VARCHAR(2000) NOT NULL DEFAULT '',
    "acknowledgedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerformanceReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevelopmentItem" (
    "id" UUID NOT NULL,
    "personId" UUID NOT NULL,
    "createdById" UUID,
    "title" VARCHAR(200) NOT NULL,
    "detail" VARCHAR(2000) NOT NULL DEFAULT '',
    "dueDate" DATE,
    "doneAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevelopmentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedReport" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "settings" JSONB NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Objective_organisationId_idx" ON "Objective"("organisationId");

-- CreateIndex
CREATE INDEX "Objective_departmentId_idx" ON "Objective"("departmentId");

-- CreateIndex
CREATE INDEX "Objective_teamId_idx" ON "Objective"("teamId");

-- CreateIndex
CREATE INDEX "Objective_personId_idx" ON "Objective"("personId");

-- CreateIndex
CREATE INDEX "Objective_ownerId_idx" ON "Objective"("ownerId");

-- CreateIndex
CREATE INDEX "Objective_parentId_idx" ON "Objective"("parentId");

-- CreateIndex
CREATE INDEX "KeyResult_objectiveId_position_idx" ON "KeyResult"("objectiveId", "position");

-- CreateIndex
CREATE INDEX "KeyResult_projectId_idx" ON "KeyResult"("projectId");

-- CreateIndex
CREATE INDEX "CheckIn_keyResultId_id_idx" ON "CheckIn"("keyResultId", "id");

-- CreateIndex
CREATE INDEX "CheckIn_authorId_idx" ON "CheckIn"("authorId");

-- CreateIndex
CREATE INDEX "Kpi_organisationId_idx" ON "Kpi"("organisationId");

-- CreateIndex
CREATE INDEX "Kpi_departmentId_idx" ON "Kpi"("departmentId");

-- CreateIndex
CREATE INDEX "Kpi_teamId_idx" ON "Kpi"("teamId");

-- CreateIndex
CREATE INDEX "Kpi_personId_idx" ON "Kpi"("personId");

-- CreateIndex
CREATE INDEX "Kpi_ownerId_idx" ON "Kpi"("ownerId");

-- CreateIndex
CREATE INDEX "KpiValue_byId_idx" ON "KpiValue"("byId");

-- CreateIndex
CREATE INDEX "Feedback_toId_idx" ON "Feedback"("toId");

-- CreateIndex
CREATE INDEX "Feedback_fromId_idx" ON "Feedback"("fromId");

-- CreateIndex
CREATE INDEX "PerformanceReview_personId_endDate_idx" ON "PerformanceReview"("personId", "endDate");

-- CreateIndex
CREATE INDEX "PerformanceReview_reviewerId_idx" ON "PerformanceReview"("reviewerId");

-- CreateIndex
CREATE INDEX "DevelopmentItem_personId_idx" ON "DevelopmentItem"("personId");

-- CreateIndex
CREATE INDEX "DevelopmentItem_createdById_idx" ON "DevelopmentItem"("createdById");

-- CreateIndex
CREATE INDEX "SavedReport_ownerId_idx" ON "SavedReport"("ownerId");

-- AddForeignKey
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_personId_fkey" FOREIGN KEY ("personId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Objective"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyResult" ADD CONSTRAINT "KeyResult_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "Objective"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyResult" ADD CONSTRAINT "KeyResult_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_keyResultId_fkey" FOREIGN KEY ("keyResultId") REFERENCES "KeyResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kpi" ADD CONSTRAINT "Kpi_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kpi" ADD CONSTRAINT "Kpi_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kpi" ADD CONSTRAINT "Kpi_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kpi" ADD CONSTRAINT "Kpi_personId_fkey" FOREIGN KEY ("personId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kpi" ADD CONSTRAINT "Kpi_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiValue" ADD CONSTRAINT "KpiValue_kpiId_fkey" FOREIGN KEY ("kpiId") REFERENCES "Kpi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiValue" ADD CONSTRAINT "KpiValue_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_toId_fkey" FOREIGN KEY ("toId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_personId_fkey" FOREIGN KEY ("personId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevelopmentItem" ADD CONSTRAINT "DevelopmentItem_personId_fkey" FOREIGN KEY ("personId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevelopmentItem" ADD CONSTRAINT "DevelopmentItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedReport" ADD CONSTRAINT "SavedReport_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Written by hand from here on.

-- Where a goal belongs matches its level.
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_place" CHECK (
  ("level" IN ('DEPARTMENT', 'TEAM')) = ("departmentId" IS NOT NULL) AND ("level" = 'TEAM') = ("teamId" IS NOT NULL) AND ("level" = 'PERSON') = ("personId" IS NOT NULL)
);
ALTER TABLE "Kpi" ADD CONSTRAINT "Kpi_place" CHECK (
  ("level" IN ('DEPARTMENT', 'TEAM')) = ("departmentId" IS NOT NULL) AND ("level" = 'TEAM') = ("teamId" IS NOT NULL) AND ("level" = 'PERSON') = ("personId" IS NOT NULL)
);
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_dates" CHECK ("endDate" > "startDate");
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_not_own_parent" CHECK ("parentId" <> "id");
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_closed" CHECK (("closedAt" IS NULL) = ("outcome" IS NULL));
ALTER TABLE "KeyResult" ADD CONSTRAINT "KeyResult_moves" CHECK ("start" <> "target");
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_not_to_oneself" CHECK ("fromId" <> "toId");
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_not_own" CHECK ("reviewerId" <> "personId");
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_dates" CHECK ("endDate" >= "startDate");
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_shared" CHECK (("state" = 'OPEN') = ("sharedAt" IS NULL) AND ("state" = 'ACKNOWLEDGED') = ("acknowledgedAt" IS NOT NULL));
CREATE UNIQUE INDEX "PerformanceReview_one_open" ON "PerformanceReview" ("personId") WHERE "state" = 'OPEN';