-- AlterTable
ALTER TABLE "User" ADD COLUMN     "earlierPasswordHash" TEXT,
ADD COLUMN     "hrHiddenSince" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "UserToken" ADD COLUMN     "handed" BOOLEAN NOT NULL DEFAULT false;

-- Links already waiting to be used: emailed ones work for 30 minutes, those passed on by hand for a day.
UPDATE "UserToken" SET "handed" = true WHERE "type" = 'PASSWORD_RESET' AND "expiresAt" - "createdAt" > interval '1 hour';
