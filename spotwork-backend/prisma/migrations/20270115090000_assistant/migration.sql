-- CreateEnum
CREATE TYPE "AiRole" AS ENUM ('PERSON', 'ASSISTANT', 'TOOLS', 'NOTICE');

-- CreateEnum
CREATE TYPE "AiProposalKind" AS ENUM ('TASKS', 'RISK', 'COMMENT', 'NOTE');

-- CreateEnum
CREATE TYPE "AiProposalState" AS ENUM ('WAITING', 'WORKING', 'DONE', 'DECLINED');

-- CreateTable
CREATE TABLE "AiSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "dailyQuestions" INTEGER NOT NULL DEFAULT 40,

    CONSTRAINT "AiSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsage" (
    "userId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "questions" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("userId","day")
);

-- CreateTable
CREATE TABLE "AiConversation" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "size" INTEGER NOT NULL DEFAULT 0,
    "busyUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiMessage" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "role" "AiRole" NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiProposal" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "turn" INTEGER NOT NULL,
    "kind" "AiProposalKind" NOT NULL,
    "state" "AiProposalState" NOT NULL DEFAULT 'WAITING',
    "data" JSONB NOT NULL,
    "made" JSONB NOT NULL DEFAULT '{}',
    "told" BOOLEAN NOT NULL DEFAULT false,
    "decidedAt" TIMESTAMPTZ(3),

    CONSTRAINT "AiProposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiUsage_day_idx" ON "AiUsage"("day");

-- CreateIndex
CREATE INDEX "AiConversation_ownerId_updatedAt_idx" ON "AiConversation"("ownerId", "updatedAt");

-- CreateIndex
CREATE INDEX "AiConversation_updatedAt_idx" ON "AiConversation"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiMessage_conversationId_position_key" ON "AiMessage"("conversationId", "position");

-- CreateIndex
CREATE INDEX "AiProposal_conversationId_idx" ON "AiProposal"("conversationId");

-- AddForeignKey
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiConversation" ADD CONSTRAINT "AiConversation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiMessage" ADD CONSTRAINT "AiMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AiConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiProposal" ADD CONSTRAINT "AiProposal_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AiConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One row of settings, and sensible limits.
ALTER TABLE "AiSettings" ADD CONSTRAINT "AiSettings_one" CHECK ("id" = 1 AND "dailyQuestions" BETWEEN 1 AND 1000);
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_counts" CHECK ("questions" >= 0 AND "inputTokens" >= 0 AND "outputTokens" >= 0);
