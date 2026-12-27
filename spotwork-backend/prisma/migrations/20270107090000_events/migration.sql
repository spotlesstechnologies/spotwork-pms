-- CreateEnum
CREATE TYPE "EventReply" AS ENUM ('WAITING', 'YES', 'NO', 'MAYBE');

-- AlterEnum
ALTER TYPE "NotificationTopic" ADD VALUE 'EVENTS';

-- CreateTable
CREATE TABLE "CalendarEvent" (
    "id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(5000) NOT NULL DEFAULT '',
    "place" VARCHAR(300) NOT NULL DEFAULT '',
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "frequency" "Frequency",
    "every" INTEGER NOT NULL DEFAULT 1,
    "until" DATE,
    "remindMinutes" INTEGER,
    "organiserId" UUID,
    "organisationId" UUID,
    "departmentId" UUID,
    "cancelledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventInvitation" (
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "reply" "EventReply" NOT NULL DEFAULT 'WAITING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventInvitation_pkey" PRIMARY KEY ("eventId","userId")
);

-- CreateTable
CREATE TABLE "EventSkip" (
    "eventId" UUID NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "EventSkip_pkey" PRIMARY KEY ("eventId","day")
);

-- CreateIndex
CREATE INDEX "CalendarEvent_startsAt_idx" ON "CalendarEvent"("startsAt");

-- CreateIndex
CREATE INDEX "CalendarEvent_organiserId_idx" ON "CalendarEvent"("organiserId");

-- CreateIndex
CREATE INDEX "CalendarEvent_organisationId_idx" ON "CalendarEvent"("organisationId");

-- CreateIndex
CREATE INDEX "CalendarEvent_departmentId_idx" ON "CalendarEvent"("departmentId");

-- CreateIndex
CREATE INDEX "EventInvitation_userId_idx" ON "EventInvitation"("userId");

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_organiserId_fkey" FOREIGN KEY ("organiserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventInvitation" ADD CONSTRAINT "EventInvitation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CalendarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventInvitation" ADD CONSTRAINT "EventInvitation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventSkip" ADD CONSTRAINT "EventSkip_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CalendarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Rules Prisma cannot express.
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_ends_after_it_starts" CHECK ("endsAt" > "startsAt");
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_every" CHECK ("every" BETWEEN 1 AND 12);
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_department_has_organisation" CHECK ("departmentId" IS NULL OR "organisationId" IS NOT NULL);
