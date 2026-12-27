-- CreateEnum
CREATE TYPE "FormKind" AS ENUM ('FORM', 'SURVEY', 'POLL', 'REQUEST', 'INCIDENT');

-- CreateEnum
CREATE TYPE "FormState" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');

-- AlterEnum
ALTER TYPE "NotificationTopic" ADD VALUE 'FORMS';

-- CreateTable
CREATE TABLE "Form" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "departmentId" UUID,
    "ownerId" UUID,
    "title" VARCHAR(160) NOT NULL,
    "intro" VARCHAR(2000) NOT NULL DEFAULT '',
    "kind" "FormKind" NOT NULL,
    "state" "FormState" NOT NULL DEFAULT 'DRAFT',
    "questions" JSONB NOT NULL,
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "oncePerPerson" BOOLEAN NOT NULL DEFAULT false,
    "showResults" BOOLEAN NOT NULL DEFAULT false,
    "closesOn" DATE,
    "requestTypeId" UUID,
    "openedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Form_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormReader" (
    "formId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "FormReader_pkey" PRIMARY KEY ("formId","userId")
);

-- CreateTable
CREATE TABLE "FormReceipt" (
    "formId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "FormReceipt_pkey" PRIMARY KEY ("formId","userId")
);

-- CreateTable
CREATE TABLE "FormResponse" (
    "id" UUID NOT NULL,
    "formId" UUID NOT NULL,
    "userId" UUID,
    "submittedAt" TIMESTAMPTZ(3),
    "requestId" UUID,
    "answers" JSONB NOT NULL,

    CONSTRAINT "FormResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Form_organisationId_state_idx" ON "Form"("organisationId", "state");

-- CreateIndex
CREATE INDEX "Form_departmentId_idx" ON "Form"("departmentId");

-- CreateIndex
CREATE INDEX "Form_ownerId_idx" ON "Form"("ownerId");

-- CreateIndex
CREATE INDEX "Form_requestTypeId_idx" ON "Form"("requestTypeId");

-- CreateIndex
CREATE INDEX "FormReader_userId_idx" ON "FormReader"("userId");

-- CreateIndex
CREATE INDEX "FormReceipt_userId_idx" ON "FormReceipt"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "FormResponse_requestId_key" ON "FormResponse"("requestId");

-- CreateIndex
CREATE INDEX "FormResponse_formId_idx" ON "FormResponse"("formId");

-- CreateIndex
CREATE INDEX "FormResponse_userId_idx" ON "FormResponse"("userId");

-- AddForeignKey
ALTER TABLE "Form" ADD CONSTRAINT "Form_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Form" ADD CONSTRAINT "Form_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Form" ADD CONSTRAINT "Form_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Form" ADD CONSTRAINT "Form_requestTypeId_fkey" FOREIGN KEY ("requestTypeId") REFERENCES "RequestType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormReader" ADD CONSTRAINT "FormReader_formId_fkey" FOREIGN KEY ("formId") REFERENCES "Form"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormReader" ADD CONSTRAINT "FormReader_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormReceipt" ADD CONSTRAINT "FormReceipt_formId_fkey" FOREIGN KEY ("formId") REFERENCES "Form"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormReceipt" ADD CONSTRAINT "FormReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormResponse" ADD CONSTRAINT "FormResponse_formId_fkey" FOREIGN KEY ("formId") REFERENCES "Form"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormResponse" ADD CONSTRAINT "FormResponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormResponse" ADD CONSTRAINT "FormResponse_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "WorkRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- What the application relies on, checked again here.
ALTER TABLE "Form" ADD CONSTRAINT "Form_open" CHECK ("state" = 'DRAFT' OR ("openedAt" IS NOT NULL AND jsonb_array_length("questions") > 0));
-- Someone has to be answered, so a form that becomes a request keeps names.
ALTER TABLE "Form" ADD CONSTRAINT "Form_anonymous" CHECK (NOT "anonymous" OR "requestTypeId" IS NULL);
-- An answer without a time is anonymous, and then nothing else may lead to the person.
ALTER TABLE "FormResponse" ADD CONSTRAINT "FormResponse_anonymous" CHECK ("submittedAt" IS NOT NULL OR ("userId" IS NULL AND "requestId" IS NULL));
