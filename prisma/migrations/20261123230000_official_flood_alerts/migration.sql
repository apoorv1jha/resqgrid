-- CreateTable
CREATE TABLE "OfficialFloodFeed" (
    "id" TEXT NOT NULL,
    "documents" JSONB NOT NULL,
    "messages" JSONB NOT NULL,
    "lastSuccessAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "leaseToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),

    CONSTRAINT "OfficialFloodFeed_pkey" PRIMARY KEY ("id")
);
