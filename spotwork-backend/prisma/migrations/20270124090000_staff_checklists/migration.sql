-- CreateEnum
CREATE TYPE "StaffChecklistKind" AS ENUM ('JOINING', 'LEAVING');

-- CreateEnum
CREATE TYPE "StaffStepWho" AS ENUM ('HR', 'MANAGER', 'PERSON', 'SOMEONE');

-- CreateTable
CREATE TABLE "StaffTemplateStep" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "kind" "StaffChecklistKind" NOT NULL,
    "position" INTEGER NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "detail" VARCHAR(500) NOT NULL DEFAULT '',
    "who" "StaffStepWho" NOT NULL,
    "someoneId" UUID,
    "days" INTEGER NOT NULL,

    CONSTRAINT "StaffTemplateStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffChecklist" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "StaffChecklistKind" NOT NULL,
    "day" DATE NOT NULL,
    "ownerId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StaffChecklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffStep" (
    "id" UUID NOT NULL,
    "checklistId" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "detail" VARCHAR(500) NOT NULL DEFAULT '',
    "assigneeId" UUID NOT NULL,
    "dueDate" DATE NOT NULL,
    "doneAt" TIMESTAMPTZ(3),
    "doneById" UUID,
    "note" VARCHAR(500) NOT NULL DEFAULT '',

    CONSTRAINT "StaffStep_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StaffTemplateStep_someoneId_idx" ON "StaffTemplateStep"("someoneId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffTemplateStep_organisationId_kind_position_key" ON "StaffTemplateStep"("organisationId", "kind", "position");

-- CreateIndex
CREATE INDEX "StaffChecklist_userId_idx" ON "StaffChecklist"("userId");

-- CreateIndex
CREATE INDEX "StaffChecklist_ownerId_idx" ON "StaffChecklist"("ownerId");

-- CreateIndex
CREATE INDEX "StaffStep_checklistId_idx" ON "StaffStep"("checklistId");

-- CreateIndex
CREATE INDEX "StaffStep_assigneeId_idx" ON "StaffStep"("assigneeId");

-- CreateIndex
CREATE INDEX "StaffStep_doneById_idx" ON "StaffStep"("doneById");

-- AddForeignKey
ALTER TABLE "StaffTemplateStep" ADD CONSTRAINT "StaffTemplateStep_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTemplateStep" ADD CONSTRAINT "StaffTemplateStep_someoneId_fkey" FOREIGN KEY ("someoneId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffChecklist" ADD CONSTRAINT "StaffChecklist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffChecklist" ADD CONSTRAINT "StaffChecklist_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffStep" ADD CONSTRAINT "StaffStep_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "StaffChecklist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffStep" ADD CONSTRAINT "StaffStep_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffStep" ADD CONSTRAINT "StaffStep_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One checklist at a time for each person. Written by hand: Prisma has no partial indexes.
CREATE UNIQUE INDEX "StaffChecklist_one_open" ON "StaffChecklist" ("userId") WHERE "closedAt" IS NULL;
