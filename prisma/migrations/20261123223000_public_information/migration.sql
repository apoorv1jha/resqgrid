-- CreateEnum
CREATE TYPE "PublicBulletinKind" AS ENUM ('ALERT', 'UPDATE', 'CAMP', 'CONTACT', 'SAFETY', 'SUPPORT', 'STATISTIC');

-- CreateTable
CREATE TABLE "PublicBulletin" (
    "id" UUID NOT NULL,
    "kind" "PublicBulletinKind" NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "phone" TEXT,
    "value" INTEGER,
    "expiresAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicBulletin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PublicBulletin_kind_publishedAt_idx" ON "PublicBulletin"("kind", "publishedAt");
