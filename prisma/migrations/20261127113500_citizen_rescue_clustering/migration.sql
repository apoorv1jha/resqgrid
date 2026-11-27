-- CreateEnum
CREATE TYPE "CitizenEmergencyCategory" AS ENUM ('TRAPPED_BY_FLOOD', 'MEDICAL_EMERGENCY', 'EVACUATION_NEEDED', 'FOOD_WATER_SHORTAGE', 'INFRASTRUCTURE_COLLAPSE', 'MISSING_PERSONS');

-- CreateEnum
CREATE TYPE "CitizenUrgencyLevel" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "WaterAccessLevel" AS ENUM ('ROOFTOP_ONLY', 'WAIST_DEEP', 'ROAD_BLOCKED', 'ACCESSIBLE_BY_BOAT', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "CitizenRequestStatus" AS ENUM ('SUBMITTED', 'CLUSTERED', 'TEAM_ASSIGNED', 'RESCUE_IN_PROGRESS', 'RESCUED', 'CLOSED');

-- CreateEnum
CREATE TYPE "RescueClusterStatus" AS ENUM ('OPEN', 'PLANNING', 'DISPATCHED', 'RESOLVED');

-- AlterTable
ALTER TABLE "Area" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "InventoryLocation" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "RescueTeam" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "RescueCluster" (
    "id" UUID NOT NULL,
    "clusterCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "centroidLat" DOUBLE PRECISION NOT NULL,
    "centroidLng" DOUBLE PRECISION NOT NULL,
    "radiusKm" DOUBLE PRECISION NOT NULL,
    "spreadKm" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "requestCount" INTEGER NOT NULL,
    "totalPeople" INTEGER NOT NULL,
    "vulnerableCount" INTEGER NOT NULL DEFAULT 0,
    "criticalCount" INTEGER NOT NULL DEFAULT 0,
    "priorityScore" INTEGER NOT NULL,
    "scoreBreakdown" JSONB NOT NULL,
    "dominantCategory" "CitizenEmergencyCategory" NOT NULL,
    "recommendedResources" JSONB NOT NULL,
    "status" "RescueClusterStatus" NOT NULL DEFAULT 'OPEN',
    "areaId" UUID,
    "operationId" UUID,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RescueCluster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CitizenRescueRequest" (
    "id" UUID NOT NULL,
    "trackingCode" TEXT NOT NULL,
    "reporterName" TEXT NOT NULL,
    "reporterPhone" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "district" TEXT NOT NULL,
    "addressLandmark" TEXT NOT NULL,
    "areaId" UUID,
    "category" "CitizenEmergencyCategory" NOT NULL,
    "urgency" "CitizenUrgencyLevel" NOT NULL,
    "waterLevel" "WaterAccessLevel" NOT NULL DEFAULT 'UNKNOWN',
    "peopleCount" INTEGER NOT NULL DEFAULT 1,
    "vulnerableCount" INTEGER NOT NULL DEFAULT 0,
    "medicalNeeds" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL,
    "needsBoat" BOOLEAN NOT NULL DEFAULT false,
    "needsMedical" BOOLEAN NOT NULL DEFAULT false,
    "needsFoodWater" BOOLEAN NOT NULL DEFAULT false,
    "status" "CitizenRequestStatus" NOT NULL DEFAULT 'SUBMITTED',
    "clusterId" UUID,
    "assignedOperationId" UUID,
    "statusNotes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CitizenRescueRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CitizenRequestEvent" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "status" "CitizenRequestStatus" NOT NULL,
    "note" TEXT NOT NULL,
    "actorId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CitizenRequestEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RescueCluster_clusterCode_key" ON "RescueCluster"("clusterCode");

-- CreateIndex
CREATE INDEX "RescueCluster_status_priorityScore_idx" ON "RescueCluster"("status", "priorityScore");

-- CreateIndex
CREATE INDEX "RescueCluster_district_status_idx" ON "RescueCluster"("district", "status");

-- CreateIndex
CREATE INDEX "RescueCluster_operationId_idx" ON "RescueCluster"("operationId");

-- CreateIndex
CREATE UNIQUE INDEX "CitizenRescueRequest_trackingCode_key" ON "CitizenRescueRequest"("trackingCode");

-- CreateIndex
CREATE INDEX "CitizenRescueRequest_status_createdAt_idx" ON "CitizenRescueRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CitizenRescueRequest_district_status_idx" ON "CitizenRescueRequest"("district", "status");

-- CreateIndex
CREATE INDEX "CitizenRescueRequest_clusterId_idx" ON "CitizenRescueRequest"("clusterId");

-- CreateIndex
CREATE INDEX "CitizenRescueRequest_latitude_longitude_idx" ON "CitizenRescueRequest"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "CitizenRequestEvent_requestId_createdAt_idx" ON "CitizenRequestEvent"("requestId", "createdAt");

-- AddForeignKey
ALTER TABLE "RescueCluster" ADD CONSTRAINT "RescueCluster_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RescueCluster" ADD CONSTRAINT "RescueCluster_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "RescueOperation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitizenRescueRequest" ADD CONSTRAINT "CitizenRescueRequest_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitizenRescueRequest" ADD CONSTRAINT "CitizenRescueRequest_clusterId_fkey" FOREIGN KEY ("clusterId") REFERENCES "RescueCluster"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitizenRescueRequest" ADD CONSTRAINT "CitizenRescueRequest_assignedOperationId_fkey" FOREIGN KEY ("assignedOperationId") REFERENCES "RescueOperation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitizenRequestEvent" ADD CONSTRAINT "CitizenRequestEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "CitizenRescueRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitizenRequestEvent" ADD CONSTRAINT "CitizenRequestEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
