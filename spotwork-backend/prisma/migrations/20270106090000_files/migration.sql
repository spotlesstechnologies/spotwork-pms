-- CreateTable
CREATE TABLE "StoredFile" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "size" INTEGER NOT NULL,
    "mime" VARCHAR(100) NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "seconds" INTEGER,
    "scannedAt" TIMESTAMPTZ(3),
    "uploadedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "taskId" UUID,
    "reportId" UUID,
    "messageId" UUID,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoredFile_uploadedById_idx" ON "StoredFile"("uploadedById");

-- CreateIndex
CREATE INDEX "StoredFile_taskId_idx" ON "StoredFile"("taskId");

-- CreateIndex
CREATE INDEX "StoredFile_reportId_idx" ON "StoredFile"("reportId");

-- CreateIndex
CREATE INDEX "StoredFile_messageId_idx" ON "StoredFile"("messageId");

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "DailyReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Rules Prisma cannot express.
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_one_place" CHECK (num_nonnulls("taskId", "reportId", "messageId") <= 1);
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_not_empty" CHECK ("size" > 0);
CREATE INDEX "StoredFile_unused" ON "StoredFile" ("createdAt") WHERE num_nonnulls("taskId", "reportId", "messageId") = 0;
