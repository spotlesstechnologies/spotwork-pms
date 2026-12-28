-- CreateEnum
CREATE TYPE "ShiftSwapState" AS ENUM ('ASKED', 'ACCEPTED', 'APPROVED', 'DECLINED', 'REFUSED', 'WITHDRAWN', 'LAPSED');

-- CreateTable
CREATE TABLE "ShiftSwap" (
    "id" UUID NOT NULL,
    "shiftId" UUID NOT NULL,
    "returnShiftId" UUID,
    "fromId" UUID NOT NULL,
    "toId" UUID NOT NULL,
    "state" "ShiftSwapState" NOT NULL DEFAULT 'ASKED',
    "note" VARCHAR(300) NOT NULL DEFAULT '',
    "reason" VARCHAR(300) NOT NULL DEFAULT '',
    "decidedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ShiftSwap_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShiftSwap_shiftId_idx" ON "ShiftSwap"("shiftId");

-- CreateIndex
CREATE INDEX "ShiftSwap_returnShiftId_idx" ON "ShiftSwap"("returnShiftId");

-- CreateIndex
CREATE INDEX "ShiftSwap_fromId_idx" ON "ShiftSwap"("fromId");

-- CreateIndex
CREATE INDEX "ShiftSwap_toId_idx" ON "ShiftSwap"("toId");

-- CreateIndex
CREATE INDEX "ShiftSwap_decidedById_idx" ON "ShiftSwap"("decidedById");

-- AddForeignKey
ALTER TABLE "ShiftSwap" ADD CONSTRAINT "ShiftSwap_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwap" ADD CONSTRAINT "ShiftSwap_returnShiftId_fkey" FOREIGN KEY ("returnShiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwap" ADD CONSTRAINT "ShiftSwap_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwap" ADD CONSTRAINT "ShiftSwap_toId_fkey" FOREIGN KEY ("toId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwap" ADD CONSTRAINT "ShiftSwap_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Written by hand: what the API checks holds for anything else that writes here.
CREATE UNIQUE INDEX "ShiftSwap_one_open" ON "ShiftSwap"("shiftId") WHERE "state" IN ('ASKED', 'ACCEPTED');
ALTER TABLE "ShiftSwap" ADD CONSTRAINT "ShiftSwap_people" CHECK ("fromId" <> "toId" AND "shiftId" IS DISTINCT FROM "returnShiftId");
ALTER TABLE "ShiftSwap" ADD CONSTRAINT "ShiftSwap_closed" CHECK (("state" IN ('ASKED', 'ACCEPTED')) = ("closedAt" IS NULL));
