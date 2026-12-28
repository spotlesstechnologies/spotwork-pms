-- CreateEnum
CREATE TYPE "EquipmentKind" AS ENUM ('LAPTOP', 'COMPUTER', 'PHONE', 'TABLET', 'SCREEN', 'SIM', 'KEY', 'VEHICLE', 'OTHER');

-- CreateTable
CREATE TABLE "Equipment" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "tag" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" "EquipmentKind" NOT NULL,
    "serial" VARCHAR(80) NOT NULL DEFAULT '',
    "note" VARCHAR(500) NOT NULL DEFAULT '',
    "boughtOn" DATE,
    "retiredAt" TIMESTAMPTZ(3),
    "retiredReason" VARCHAR(300) NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentLoan" (
    "id" UUID NOT NULL,
    "equipmentId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "givenOn" DATE NOT NULL,
    "givenById" UUID,
    "givenNote" VARCHAR(300) NOT NULL DEFAULT '',
    "confirmedAt" TIMESTAMPTZ(3),
    "returnedOn" DATE,
    "returnedToId" UUID,
    "returnNote" VARCHAR(300) NOT NULL DEFAULT '',

    CONSTRAINT "EquipmentLoan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_organisationId_tag_key" ON "Equipment"("organisationId", "tag");

-- CreateIndex
CREATE INDEX "EquipmentLoan_equipmentId_idx" ON "EquipmentLoan"("equipmentId");

-- CreateIndex
CREATE INDEX "EquipmentLoan_userId_idx" ON "EquipmentLoan"("userId");

-- CreateIndex
CREATE INDEX "EquipmentLoan_givenById_idx" ON "EquipmentLoan"("givenById");

-- CreateIndex
CREATE INDEX "EquipmentLoan_returnedToId_idx" ON "EquipmentLoan"("returnedToId");

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentLoan" ADD CONSTRAINT "EquipmentLoan_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentLoan" ADD CONSTRAINT "EquipmentLoan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentLoan" ADD CONSTRAINT "EquipmentLoan_givenById_fkey" FOREIGN KEY ("givenById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentLoan" ADD CONSTRAINT "EquipmentLoan_returnedToId_fkey" FOREIGN KEY ("returnedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One person at a time has it. Written by hand: Prisma has no partial indexes.
CREATE UNIQUE INDEX "EquipmentLoan_one_open" ON "EquipmentLoan" ("equipmentId") WHERE "returnedOn" IS NULL;
