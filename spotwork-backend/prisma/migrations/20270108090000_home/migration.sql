-- CreateTable
CREATE TABLE "ProjectFavourite" (
    "userId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectFavourite_pkey" PRIMARY KEY ("userId","projectId")
);

-- CreateTable
CREATE TABLE "HomeLayout" (
    "userId" UUID NOT NULL,
    "order" VARCHAR(20)[],
    "hidden" VARCHAR(20)[],

    CONSTRAINT "HomeLayout_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "ProjectFavourite_projectId_idx" ON "ProjectFavourite"("projectId");

-- AddForeignKey
ALTER TABLE "ProjectFavourite" ADD CONSTRAINT "ProjectFavourite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectFavourite" ADD CONSTRAINT "ProjectFavourite_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomeLayout" ADD CONSTRAINT "HomeLayout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

