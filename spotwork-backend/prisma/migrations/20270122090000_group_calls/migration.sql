-- Calls are kept for a day at most, and none can go on through this change.
DELETE FROM "Call";

-- CreateEnum
CREATE TYPE "CallPlace" AS ENUM ('RINGING', 'IN', 'LEFT', 'DECLINED', 'MISSED');

-- DropForeignKey
ALTER TABLE "Call" DROP CONSTRAINT "Call_calleeId_fkey";

-- DropForeignKey
ALTER TABLE "CallSignal" DROP CONSTRAINT "CallSignal_fromId_fkey";

-- DropIndex
DROP INDEX "Call_calleeId_idx";

-- DropIndex
DROP INDEX "CallSignal_callId_id_idx";

-- DropIndex
DROP INDEX "CallSignal_fromId_idx";

-- AlterTable
ALTER TABLE "Call" DROP COLUMN "calleeId",
DROP COLUMN "calleeSeat",
DROP COLUMN "calleeSeenAt",
DROP COLUMN "callerSeat",
DROP COLUMN "callerSeenAt",
ADD COLUMN     "group" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "CallSignal" DROP COLUMN "fromId",
ADD COLUMN     "fromSeat" UUID NOT NULL,
ADD COLUMN     "toSeat" UUID NOT NULL;

-- CreateTable
CREATE TABLE "CallPerson" (
    "callId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "place" "CallPlace" NOT NULL DEFAULT 'RINGING',
    "seat" UUID,
    "seenAt" TIMESTAMPTZ(3),

    CONSTRAINT "CallPerson_pkey" PRIMARY KEY ("callId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "CallPerson_seat_key" ON "CallPerson"("seat");

-- CreateIndex
CREATE INDEX "CallPerson_userId_idx" ON "CallPerson"("userId");

-- CreateIndex
CREATE INDEX "CallSignal_callId_idx" ON "CallSignal"("callId");

-- CreateIndex
CREATE INDEX "CallSignal_toSeat_id_idx" ON "CallSignal"("toSeat", "id");

-- CreateIndex
CREATE INDEX "CallSignal_fromSeat_idx" ON "CallSignal"("fromSeat");

-- AddForeignKey
ALTER TABLE "CallPerson" ADD CONSTRAINT "CallPerson_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallPerson" ADD CONSTRAINT "CallPerson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
