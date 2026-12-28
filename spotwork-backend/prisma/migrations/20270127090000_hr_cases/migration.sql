-- CreateEnum
CREATE TYPE "HrCaseKind" AS ENUM ('CONCERN', 'CONDUCT', 'PERFORMANCE', 'HEALTH', 'ADJUSTMENT', 'PAY', 'OTHER');

-- AlterTable
ALTER TABLE "StoredFile" ADD COLUMN     "hrEntryId" UUID;

-- CreateTable
CREATE TABLE "HrCase" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "organisationId" UUID NOT NULL,
    "aboutId" UUID NOT NULL,
    "raisedByThem" BOOLEAN NOT NULL DEFAULT false,
    "kind" "HrCaseKind" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "onlyNamed" BOOLEAN NOT NULL DEFAULT false,
    "outcome" VARCHAR(4000) NOT NULL DEFAULT '',
    "closedAt" TIMESTAMPTZ(3),
    "keepUntil" DATE,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HrCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HrCaseHandler" (
    "caseId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "HrCaseHandler_pkey" PRIMARY KEY ("caseId","userId")
);

-- CreateTable
CREATE TABLE "HrCaseEntry" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "authorId" UUID,
    "text" VARCHAR(10000) NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HrCaseEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HrCase_number_key" ON "HrCase"("number");

-- CreateIndex
CREATE INDEX "HrCase_aboutId_idx" ON "HrCase"("aboutId");

-- CreateIndex
CREATE INDEX "HrCase_organisationId_idx" ON "HrCase"("organisationId");

-- CreateIndex
CREATE INDEX "HrCaseHandler_userId_idx" ON "HrCaseHandler"("userId");

-- CreateIndex
CREATE INDEX "HrCaseEntry_caseId_idx" ON "HrCaseEntry"("caseId");

-- CreateIndex
CREATE INDEX "HrCaseEntry_authorId_idx" ON "HrCaseEntry"("authorId");

-- CreateIndex
CREATE INDEX "StoredFile_hrEntryId_idx" ON "StoredFile"("hrEntryId");

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_hrEntryId_fkey" FOREIGN KEY ("hrEntryId") REFERENCES "HrCaseEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrCase" ADD CONSTRAINT "HrCase_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrCase" ADD CONSTRAINT "HrCase_aboutId_fkey" FOREIGN KEY ("aboutId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrCaseHandler" ADD CONSTRAINT "HrCaseHandler_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "HrCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrCaseHandler" ADD CONSTRAINT "HrCaseHandler_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrCaseEntry" ADD CONSTRAINT "HrCaseEntry_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "HrCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrCaseEntry" ADD CONSTRAINT "HrCaseEntry_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Written by hand: a closed case always says until when it is kept.
ALTER TABLE "HrCase" ADD CONSTRAINT "HrCase_closed" CHECK (("closedAt" IS NULL) = ("keepUntil" IS NULL));
