-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "points" INTEGER,
ADD COLUMN     "rank" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sprintId" UUID;

-- CreateTable
CREATE TABLE "Sprint" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "goal" VARCHAR(500) NOT NULL DEFAULT '',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "committedPoints" INTEGER,
    "committedTasks" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sprint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SprintDay" (
    "sprintId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "totalPoints" INTEGER NOT NULL,
    "donePoints" INTEGER NOT NULL,
    "totalTasks" INTEGER NOT NULL,
    "doneTasks" INTEGER NOT NULL,

    CONSTRAINT "SprintDay_pkey" PRIMARY KEY ("sprintId","date")
);

-- CreateIndex
CREATE UNIQUE INDEX "Sprint_projectId_name_key" ON "Sprint"("projectId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Sprint_id_projectId_key" ON "Sprint"("id", "projectId");

-- CreateIndex
CREATE INDEX "Task_sprintId_rank_idx" ON "Task"("sprintId", "rank");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_sprintId_projectId_fkey" FOREIGN KEY ("sprintId", "projectId") REFERENCES "Sprint"("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SprintDay" ADD CONSTRAINT "SprintDay_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "Sprint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing work starts in the backlog in the order it was created.
UPDATE "Task" SET "rank" = "number" WHERE "parentId" IS NULL;

-- ---------------------------------------------------------------------------
-- Rules the Prisma schema language cannot express. Keep these when editing.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX "Sprint_one_running" ON "Sprint"("projectId") WHERE "startedAt" IS NOT NULL AND "completedAt" IS NULL;

ALTER TABLE "Sprint"
  ADD CONSTRAINT "Sprint_dates_in_order" CHECK ("startDate" <= "endDate"),
  ADD CONSTRAINT "Sprint_started_before_completed" CHECK ("completedAt" IS NULL OR "startedAt" IS NOT NULL),
  ADD CONSTRAINT "Sprint_commitment_when_started" CHECK (("startedAt" IS NULL) = ("committedPoints" IS NULL) AND ("startedAt" IS NULL) = ("committedTasks" IS NULL));

ALTER TABLE "Task"
  ADD CONSTRAINT "Task_only_main_tasks_are_planned" CHECK ("parentId" IS NULL OR ("sprintId" IS NULL AND "points" IS NULL)),
  ADD CONSTRAINT "Task_points_in_range" CHECK ("points" BETWEEN 0 AND 100);
