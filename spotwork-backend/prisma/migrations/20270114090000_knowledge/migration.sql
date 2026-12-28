-- CreateEnum
CREATE TYPE "WikiKind" AS ENUM ('PAGE', 'PROCEDURE', 'POLICY', 'HANDBOOK', 'TECHNICAL', 'TRAINING', 'FAQ');

-- CreateEnum
CREATE TYPE "WikiState" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "NoteKind" AS ENUM ('NOTE', 'MEETING', 'IDEA');

-- AlterEnum
ALTER TYPE "NotificationTopic" ADD VALUE 'KNOWLEDGE';

-- AlterTable
ALTER TABLE "StoredFile" ADD COLUMN     "onlyDraft" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pageId" UUID;

-- CreateTable
CREATE TABLE "WikiSpace" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "departmentId" UUID,
    "projectId" UUID,
    "name" VARCHAR(120) NOT NULL,
    "about" VARCHAR(500) NOT NULL DEFAULT '',
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WikiSpace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WikiWriter" (
    "spaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "WikiWriter_pkey" PRIMARY KEY ("spaceId","userId")
);

-- CreateTable
CREATE TABLE "WikiPage" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "parentId" UUID,
    "position" INTEGER NOT NULL,
    "kind" "WikiKind" NOT NULL DEFAULT 'PAGE',
    "state" "WikiState" NOT NULL DEFAULT 'DRAFT',
    "title" VARCHAR(200) NOT NULL,
    "content" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "publishedTitle" VARCHAR(200) NOT NULL DEFAULT '',
    "publishedContent" JSONB,
    "publishedText" TEXT NOT NULL DEFAULT '',
    "publishedAt" TIMESTAMPTZ(3),
    "publishedById" UUID,
    "submittedById" UUID,
    "reviewNote" VARCHAR(1000) NOT NULL DEFAULT '',
    "createdById" UUID,
    "updatedById" UUID,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WikiPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WikiVersion" (
    "pageId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content" JSONB NOT NULL,
    "note" VARCHAR(300) NOT NULL DEFAULT '',
    "publishedById" UUID,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WikiVersion_pkey" PRIMARY KEY ("pageId","number")
);

-- CreateTable
CREATE TABLE "WikiComment" (
    "id" UUID NOT NULL,
    "pageId" UUID NOT NULL,
    "authorId" UUID,
    "body" VARCHAR(5000) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WikiComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notebook" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notebook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Note" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "kind" "NoteKind" NOT NULL DEFAULT 'NOTE',
    "notebookId" UUID,
    "projectId" UUID,
    "eventId" UUID,
    "title" VARCHAR(200) NOT NULL DEFAULT '',
    "content" JSONB NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "remindAt" TIMESTAMPTZ(3),
    "remindedAt" TIMESTAMPTZ(3),
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoteShare" (
    "noteId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "canEdit" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "NoteShare_pkey" PRIMARY KEY ("noteId","userId")
);

-- CreateTable
CREATE TABLE "Bookmark" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "url" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Whiteboard" (
    "id" UUID NOT NULL,
    "ownerId" UUID,
    "title" VARCHAR(160) NOT NULL,
    "projectId" UUID,
    "organisationId" UUID,
    "departmentId" UUID,
    "openToChange" BOOLEAN NOT NULL DEFAULT true,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Whiteboard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhiteboardShare" (
    "boardId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "canEdit" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "WhiteboardShare_pkey" PRIMARY KEY ("boardId","userId")
);

-- CreateTable
CREATE TABLE "WhiteboardItem" (
    "id" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "removed" BOOLEAN NOT NULL DEFAULT false,
    "data" JSONB NOT NULL,

    CONSTRAINT "WhiteboardItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhiteboardComment" (
    "id" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "itemId" UUID,
    "authorId" UUID,
    "body" VARCHAR(2000) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhiteboardComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WikiSpace_organisationId_idx" ON "WikiSpace"("organisationId");

-- CreateIndex
CREATE INDEX "WikiSpace_departmentId_idx" ON "WikiSpace"("departmentId");

-- CreateIndex
CREATE INDEX "WikiSpace_projectId_idx" ON "WikiSpace"("projectId");

-- CreateIndex
CREATE INDEX "WikiWriter_userId_idx" ON "WikiWriter"("userId");

-- CreateIndex
CREATE INDEX "WikiPage_spaceId_parentId_position_idx" ON "WikiPage"("spaceId", "parentId", "position");

-- CreateIndex
CREATE INDEX "WikiPage_parentId_idx" ON "WikiPage"("parentId");

-- CreateIndex
CREATE INDEX "WikiPage_publishedAt_idx" ON "WikiPage"("publishedAt");

-- CreateIndex
CREATE INDEX "WikiVersion_publishedById_idx" ON "WikiVersion"("publishedById");

-- CreateIndex
CREATE INDEX "WikiComment_pageId_id_idx" ON "WikiComment"("pageId", "id");

-- CreateIndex
CREATE INDEX "WikiComment_authorId_idx" ON "WikiComment"("authorId");

-- CreateIndex
CREATE INDEX "Notebook_ownerId_idx" ON "Notebook"("ownerId");

-- CreateIndex
CREATE INDEX "Note_ownerId_updatedAt_idx" ON "Note"("ownerId", "updatedAt");

-- CreateIndex
CREATE INDEX "Note_notebookId_idx" ON "Note"("notebookId");

-- CreateIndex
CREATE INDEX "Note_projectId_idx" ON "Note"("projectId");

-- CreateIndex
CREATE INDEX "Note_eventId_idx" ON "Note"("eventId");

-- CreateIndex
CREATE INDEX "Note_remindAt_idx" ON "Note"("remindAt");

-- CreateIndex
CREATE INDEX "NoteShare_userId_idx" ON "NoteShare"("userId");

-- CreateIndex
CREATE INDEX "Bookmark_ownerId_idx" ON "Bookmark"("ownerId");

-- CreateIndex
CREATE INDEX "Whiteboard_ownerId_idx" ON "Whiteboard"("ownerId");

-- CreateIndex
CREATE INDEX "Whiteboard_projectId_idx" ON "Whiteboard"("projectId");

-- CreateIndex
CREATE INDEX "Whiteboard_organisationId_idx" ON "Whiteboard"("organisationId");

-- CreateIndex
CREATE INDEX "Whiteboard_departmentId_idx" ON "Whiteboard"("departmentId");

-- CreateIndex
CREATE INDEX "WhiteboardShare_userId_idx" ON "WhiteboardShare"("userId");

-- CreateIndex
CREATE INDEX "WhiteboardItem_boardId_seq_idx" ON "WhiteboardItem"("boardId", "seq");

-- CreateIndex
CREATE INDEX "WhiteboardComment_boardId_id_idx" ON "WhiteboardComment"("boardId", "id");

-- CreateIndex
CREATE INDEX "WhiteboardComment_authorId_idx" ON "WhiteboardComment"("authorId");

-- CreateIndex
CREATE INDEX "StoredFile_pageId_idx" ON "StoredFile"("pageId");

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "WikiPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiSpace" ADD CONSTRAINT "WikiSpace_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiSpace" ADD CONSTRAINT "WikiSpace_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiSpace" ADD CONSTRAINT "WikiSpace_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiWriter" ADD CONSTRAINT "WikiWriter_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "WikiSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiWriter" ADD CONSTRAINT "WikiWriter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiPage" ADD CONSTRAINT "WikiPage_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "WikiSpace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiPage" ADD CONSTRAINT "WikiPage_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "WikiPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiVersion" ADD CONSTRAINT "WikiVersion_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "WikiPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiVersion" ADD CONSTRAINT "WikiVersion_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiComment" ADD CONSTRAINT "WikiComment_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "WikiPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiComment" ADD CONSTRAINT "WikiComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notebook" ADD CONSTRAINT "Notebook_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_notebookId_fkey" FOREIGN KEY ("notebookId") REFERENCES "Notebook"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CalendarEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteShare" ADD CONSTRAINT "NoteShare_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteShare" ADD CONSTRAINT "NoteShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Whiteboard" ADD CONSTRAINT "Whiteboard_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Whiteboard" ADD CONSTRAINT "Whiteboard_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Whiteboard" ADD CONSTRAINT "Whiteboard_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Whiteboard" ADD CONSTRAINT "Whiteboard_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhiteboardShare" ADD CONSTRAINT "WhiteboardShare_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Whiteboard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhiteboardShare" ADD CONSTRAINT "WhiteboardShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhiteboardItem" ADD CONSTRAINT "WhiteboardItem_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Whiteboard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhiteboardComment" ADD CONSTRAINT "WhiteboardComment_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Whiteboard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhiteboardComment" ADD CONSTRAINT "WhiteboardComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Written by hand from here on.

-- A file belongs to one thing at most, now also to a page.
ALTER TABLE "StoredFile" DROP CONSTRAINT "StoredFile_one_place";
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_one_place" CHECK (num_nonnulls("taskId", "reportId", "messageId", "requestId", "pageId") <= 1);
DROP INDEX "StoredFile_unused";
CREATE INDEX "StoredFile_unused" ON "StoredFile" ("createdAt") WHERE num_nonnulls("taskId", "reportId", "messageId", "requestId", "pageId") = 0;

ALTER TABLE "WikiSpace" ADD CONSTRAINT "WikiSpace_place" CHECK ("projectId" IS NULL OR "departmentId" IS NULL);
ALTER TABLE "WikiPage" ADD CONSTRAINT "WikiPage_not_beneath_itself" CHECK ("parentId" <> "id");
-- Readers never find a published page without its words.
ALTER TABLE "WikiPage" ADD CONSTRAINT "WikiPage_published" CHECK (("publishedAt" IS NULL) = ("publishedContent" IS NULL) AND ("state" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL));
ALTER TABLE "Note" ADD CONSTRAINT "Note_reminded" CHECK ("remindedAt" IS NULL OR "remindAt" IS NOT NULL);
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_url" CHECK ("url" ~* '^(https?:|mailto:|/($|[^/\\]))');
ALTER TABLE "Whiteboard" ADD CONSTRAINT "Whiteboard_place" CHECK (("projectId" IS NULL OR "organisationId" IS NULL) AND ("departmentId" IS NULL OR "organisationId" IS NOT NULL));
