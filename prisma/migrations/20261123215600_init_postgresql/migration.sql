-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'AUTHORITY', 'GROUND_OFFICER');

-- CreateEnum
CREATE TYPE "ResourceUnit" AS ENUM ('PIECE', 'BOX', 'PACKET', 'LITER', 'KG', 'SET');

-- CreateEnum
CREATE TYPE "InventoryTransactionType" AS ENUM ('STOCK_IN', 'STOCK_ADJUSTMENT_IN', 'STOCK_ADJUSTMENT_OUT', 'MARK_MAINTENANCE', 'RESTORE_FROM_MAINTENANCE', 'MARK_UNUSABLE', 'RESERVE', 'RELEASE', 'DISPATCH', 'RECEIVE_DELIVERY', 'REPORT_SHORTAGE', 'QUARANTINE_DELIVERY');

-- CreateEnum
CREATE TYPE "UnusableDisposition" AS ENUM ('DAMAGED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "InventoryBalanceState" AS ENUM ('AVAILABLE', 'RESERVED', 'IN_TRANSIT', 'DELIVERED', 'UNRESOLVED_SHORTAGE', 'QUARANTINED');

-- CreateEnum
CREATE TYPE "OrganizationType" AS ENUM ('NDRF', 'SDRF', 'FIRE_SERVICE', 'POLICE', 'MEDICAL', 'VOLUNTEER', 'OTHER');

-- CreateEnum
CREATE TYPE "TeamStatus" AS ENUM ('AVAILABLE', 'ASSIGNED', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "OperationPriority" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "OperationStatus" AS ENUM ('PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ResourceRequestStatus" AS ENUM ('PENDING', 'PARTIALLY_ALLOCATED', 'ALLOCATED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('DISPATCHED', 'RESERVED', 'PARTIALLY_RELEASED', 'CANCELLED', 'RELEASED');

-- CreateEnum
CREATE TYPE "AllocationEventType" AS ENUM ('ALLOCATION_CREATED', 'ALLOCATION_MODIFIED', 'RESERVATION_CREATED', 'RESERVATION_RELEASED', 'ALLOCATION_CANCELLED', 'COORDINATION_NOTE_ADDED');

-- CreateEnum
CREATE TYPE "DispatchStatus" AS ENUM ('PREPARING', 'IN_TRANSIT', 'PARTIALLY_VERIFIED', 'VERIFIED', 'DISCREPANCY_REPORTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DeliveryVerificationStatus" AS ENUM ('VERIFIED', 'PARTIAL', 'DISCREPANCY', 'REJECTED');

-- CreateEnum
CREATE TYPE "DiscrepancyType" AS ENUM ('SHORTAGE', 'EXCESS', 'DAMAGED', 'WRONG_RESOURCE', 'OTHER');

-- CreateEnum
CREATE TYPE "DiscrepancyStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'ESCALATED');

-- CreateEnum
CREATE TYPE "DispatchEventType" AS ENUM ('DISPATCH_CREATED', 'DISPATCH_SENT', 'DISPATCH_CANCELLED', 'DELIVERY_VERIFIED', 'PARTIAL_DELIVERY', 'SHORTAGE_REPORTED', 'DAMAGE_REPORTED', 'EXCESS_REPORTED', 'ISSUE_REPORTED', 'DISCREPANCY_REVIEWED', 'DISCREPANCY_ESCALATED', 'REVERIFICATION_REQUESTED', 'DISCREPANCY_RESOLVED');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldAssignment" (
    "id" UUID NOT NULL,
    "officerId" UUID NOT NULL,
    "areaId" UUID NOT NULL,
    "assignedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FieldAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Area" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Area_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityState" (
    "id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SecurityState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceCategory" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Resource" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "categoryId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "unit" "ResourceUnit" NOT NULL,
    "isConsumable" BOOLEAN NOT NULL,
    "requiresExpiryTracking" BOOLEAN NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Resource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryLocation" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "areaId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryBatch" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "expiryDate" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryStock" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "batchId" UUID,
    "batchKey" TEXT NOT NULL,
    "availableQty" INTEGER NOT NULL DEFAULT 0,
    "reservedQty" INTEGER NOT NULL DEFAULT 0,
    "inTransitQty" INTEGER NOT NULL DEFAULT 0,
    "deliveredQty" INTEGER NOT NULL DEFAULT 0,
    "inUseQty" INTEGER NOT NULL DEFAULT 0,
    "maintenanceQty" INTEGER NOT NULL DEFAULT 0,
    "unusableQty" INTEGER NOT NULL DEFAULT 0,
    "lostQty" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "unresolvedQty" INTEGER,
    "quarantinedQty" INTEGER,

    CONSTRAINT "InventoryStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryTransaction" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "batchId" UUID,
    "transactionType" "InventoryTransactionType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit" "ResourceUnit" NOT NULL,
    "beforeState" JSONB NOT NULL,
    "afterState" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "disposition" "UnusableDisposition",
    "sourceState" "InventoryBalanceState",
    "destinationState" "InventoryBalanceState",
    "referenceType" TEXT,
    "referenceId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "performedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RescueTeam" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "organizationType" "OrganizationType" NOT NULL,
    "contactPerson" TEXT,
    "contactPhone" TEXT,
    "baseLocation" TEXT,
    "operationalStatus" "TeamStatus" NOT NULL DEFAULT 'AVAILABLE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RescueTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RescueOperation" (
    "id" UUID NOT NULL,
    "operationCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "areaId" UUID NOT NULL,
    "priority" "OperationPriority" NOT NULL,
    "status" "OperationStatus" NOT NULL DEFAULT 'PLANNED',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RescueOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationTeam" (
    "id" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "rescueTeamId" UUID NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperationTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceRequest" (
    "id" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "requestedQty" INTEGER NOT NULL,
    "fulfilledQty" INTEGER NOT NULL DEFAULT 0,
    "status" "ResourceRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" UUID NOT NULL,
    "notes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "dispatchedQty" INTEGER,

    CONSTRAINT "ResourceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Allocation" (
    "id" UUID NOT NULL,
    "allocationCode" TEXT NOT NULL,
    "operationId" UUID NOT NULL,
    "rescueTeamId" UUID NOT NULL,
    "status" "AllocationStatus" NOT NULL DEFAULT 'RESERVED',
    "allocatedById" UUID NOT NULL,
    "coordinationNotes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Allocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllocationItem" (
    "id" UUID NOT NULL,
    "allocationId" UUID NOT NULL,
    "resourceRequestId" UUID,
    "resourceId" UUID NOT NULL,
    "inventoryLocationId" UUID NOT NULL,
    "inventoryBatchId" UUID,
    "quantity" INTEGER NOT NULL,
    "releasedQty" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatchedQty" INTEGER,

    CONSTRAINT "AllocationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllocationEvent" (
    "id" UUID NOT NULL,
    "allocationId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "eventType" "AllocationEventType" NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllocationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllocationMutation" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllocationMutation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dispatch" (
    "id" UUID NOT NULL,
    "dispatchCode" TEXT NOT NULL,
    "allocationId" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "rescueTeamId" UUID NOT NULL,
    "destinationAreaId" UUID NOT NULL,
    "status" "DispatchStatus" NOT NULL DEFAULT 'PREPARING',
    "createdById" UUID NOT NULL,
    "dispatchedById" UUID,
    "dispatchedAt" TIMESTAMP(3),
    "coordinationNotes" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DispatchItem" (
    "id" UUID NOT NULL,
    "dispatchId" UUID NOT NULL,
    "allocationItemId" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "inventoryLocationId" UUID NOT NULL,
    "inventoryBatchId" UUID,
    "expectedQty" INTEGER NOT NULL,
    "verifiedReceivedQty" INTEGER NOT NULL DEFAULT 0,
    "damagedReceivedQty" INTEGER NOT NULL DEFAULT 0,
    "unresolvedQty" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DispatchItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryVerification" (
    "id" UUID NOT NULL,
    "dispatchId" UUID NOT NULL,
    "officerId" UUID NOT NULL,
    "areaId" UUID NOT NULL,
    "status" "DeliveryVerificationStatus" NOT NULL,
    "remarks" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryVerificationItem" (
    "id" UUID NOT NULL,
    "verificationId" UUID NOT NULL,
    "dispatchItemId" UUID NOT NULL,
    "receivedQty" INTEGER NOT NULL,
    "damagedQty" INTEGER NOT NULL,
    "creditedQty" INTEGER NOT NULL,
    "missingQty" INTEGER NOT NULL,
    "excessQty" INTEGER NOT NULL,
    "remarks" TEXT NOT NULL,

    CONSTRAINT "DeliveryVerificationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryEvidence" (
    "id" UUID NOT NULL,
    "dispatchId" UUID NOT NULL,
    "verificationId" UUID,
    "fileKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryDiscrepancy" (
    "id" UUID NOT NULL,
    "dispatchId" UUID NOT NULL,
    "dispatchItemId" UUID NOT NULL,
    "verificationId" UUID NOT NULL,
    "discrepancyType" "DiscrepancyType" NOT NULL,
    "reportedQty" INTEGER NOT NULL,
    "remainingQty" INTEGER NOT NULL,
    "status" "DiscrepancyStatus" NOT NULL DEFAULT 'OPEN',
    "reportedById" UUID NOT NULL,
    "reviewedById" UUID,
    "resolutionNotes" TEXT,
    "resolutionAction" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "DeliveryDiscrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DispatchEvent" (
    "id" UUID NOT NULL,
    "dispatchId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "eventType" "DispatchEventType" NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DispatchEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DispatchMutation" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DispatchMutation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");

-- CreateIndex
CREATE INDEX "FieldAssignment_areaId_idx" ON "FieldAssignment"("areaId");

-- CreateIndex
CREATE INDEX "FieldAssignment_assignedById_idx" ON "FieldAssignment"("assignedById");

-- CreateIndex
CREATE UNIQUE INDEX "FieldAssignment_officerId_areaId_key" ON "FieldAssignment"("officerId", "areaId");

-- CreateIndex
CREATE INDEX "Area_state_district_idx" ON "Area"("state", "district");

-- CreateIndex
CREATE UNIQUE INDEX "Area_name_district_state_key" ON "Area"("name", "district", "state");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_createdAt_idx" ON "AuditLog"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "LoginAttempt_expiresAt_idx" ON "LoginAttempt"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ResourceCategory_nameKey_key" ON "ResourceCategory"("nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "Resource_sku_key" ON "Resource"("sku");

-- CreateIndex
CREATE INDEX "Resource_categoryId_isActive_idx" ON "Resource"("categoryId", "isActive");

-- CreateIndex
CREATE INDEX "Resource_isActive_name_idx" ON "Resource"("isActive", "name");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryLocation_code_key" ON "InventoryLocation"("code");

-- CreateIndex
CREATE INDEX "InventoryLocation_areaId_isActive_idx" ON "InventoryLocation"("areaId", "isActive");

-- CreateIndex
CREATE INDEX "InventoryLocation_state_district_idx" ON "InventoryLocation"("state", "district");

-- CreateIndex
CREATE INDEX "InventoryBatch_expiryDate_idx" ON "InventoryBatch"("expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryBatch_resourceId_locationId_batchNumber_key" ON "InventoryBatch"("resourceId", "locationId", "batchNumber");

-- CreateIndex
CREATE INDEX "InventoryStock_locationId_resourceId_idx" ON "InventoryStock"("locationId", "resourceId");

-- CreateIndex
CREATE INDEX "InventoryStock_batchId_idx" ON "InventoryStock"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryStock_resourceId_locationId_batchKey_key" ON "InventoryStock"("resourceId", "locationId", "batchKey");

-- CreateIndex
CREATE INDEX "InventoryTransaction_createdAt_id_idx" ON "InventoryTransaction"("createdAt", "id");

-- CreateIndex
CREATE INDEX "InventoryTransaction_resourceId_createdAt_idx" ON "InventoryTransaction"("resourceId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryTransaction_locationId_createdAt_idx" ON "InventoryTransaction"("locationId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryTransaction_batchId_idx" ON "InventoryTransaction"("batchId");

-- CreateIndex
CREATE INDEX "InventoryTransaction_referenceType_referenceId_idx" ON "InventoryTransaction"("referenceType", "referenceId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryTransaction_performedById_idempotencyKey_key" ON "InventoryTransaction"("performedById", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "RescueTeam_code_key" ON "RescueTeam"("code");

-- CreateIndex
CREATE INDEX "RescueTeam_isActive_operationalStatus_idx" ON "RescueTeam"("isActive", "operationalStatus");

-- CreateIndex
CREATE INDEX "RescueTeam_organizationType_name_idx" ON "RescueTeam"("organizationType", "name");

-- CreateIndex
CREATE UNIQUE INDEX "RescueOperation_operationCode_key" ON "RescueOperation"("operationCode");

-- CreateIndex
CREATE INDEX "RescueOperation_areaId_status_idx" ON "RescueOperation"("areaId", "status");

-- CreateIndex
CREATE INDEX "RescueOperation_createdAt_id_idx" ON "RescueOperation"("createdAt", "id");

-- CreateIndex
CREATE INDEX "OperationTeam_rescueTeamId_isActive_idx" ON "OperationTeam"("rescueTeamId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "OperationTeam_operationId_rescueTeamId_key" ON "OperationTeam"("operationId", "rescueTeamId");

-- CreateIndex
CREATE INDEX "ResourceRequest_operationId_createdAt_idx" ON "ResourceRequest"("operationId", "createdAt");

-- CreateIndex
CREATE INDEX "ResourceRequest_resourceId_status_idx" ON "ResourceRequest"("resourceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Allocation_allocationCode_key" ON "Allocation"("allocationCode");

-- CreateIndex
CREATE INDEX "Allocation_operationId_status_createdAt_idx" ON "Allocation"("operationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Allocation_rescueTeamId_status_idx" ON "Allocation"("rescueTeamId", "status");

-- CreateIndex
CREATE INDEX "Allocation_createdAt_id_idx" ON "Allocation"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AllocationItem_allocationId_idx" ON "AllocationItem"("allocationId");

-- CreateIndex
CREATE INDEX "AllocationItem_resourceRequestId_idx" ON "AllocationItem"("resourceRequestId");

-- CreateIndex
CREATE INDEX "AllocationItem_resourceId_allocationId_idx" ON "AllocationItem"("resourceId", "allocationId");

-- CreateIndex
CREATE INDEX "AllocationEvent_allocationId_createdAt_id_idx" ON "AllocationEvent"("allocationId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AllocationMutation_actorId_idempotencyKey_key" ON "AllocationMutation"("actorId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Dispatch_dispatchCode_key" ON "Dispatch"("dispatchCode");

-- CreateIndex
CREATE INDEX "Dispatch_allocationId_status_idx" ON "Dispatch"("allocationId", "status");

-- CreateIndex
CREATE INDEX "Dispatch_destinationAreaId_status_createdAt_idx" ON "Dispatch"("destinationAreaId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Dispatch_operationId_status_idx" ON "Dispatch"("operationId", "status");

-- CreateIndex
CREATE INDEX "Dispatch_rescueTeamId_createdAt_idx" ON "Dispatch"("rescueTeamId", "createdAt");

-- CreateIndex
CREATE INDEX "Dispatch_createdAt_id_idx" ON "Dispatch"("createdAt", "id");

-- CreateIndex
CREATE INDEX "DispatchItem_allocationItemId_idx" ON "DispatchItem"("allocationItemId");

-- CreateIndex
CREATE INDEX "DispatchItem_resourceId_dispatchId_idx" ON "DispatchItem"("resourceId", "dispatchId");

-- CreateIndex
CREATE UNIQUE INDEX "DispatchItem_dispatchId_allocationItemId_key" ON "DispatchItem"("dispatchId", "allocationItemId");

-- CreateIndex
CREATE INDEX "DeliveryVerification_dispatchId_createdAt_id_idx" ON "DeliveryVerification"("dispatchId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "DeliveryVerification_officerId_createdAt_idx" ON "DeliveryVerification"("officerId", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryVerificationItem_dispatchItemId_idx" ON "DeliveryVerificationItem"("dispatchItemId");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryVerificationItem_verificationId_dispatchItemId_key" ON "DeliveryVerificationItem"("verificationId", "dispatchItemId");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryEvidence_fileKey_key" ON "DeliveryEvidence"("fileKey");

-- CreateIndex
CREATE INDEX "DeliveryEvidence_verificationId_idx" ON "DeliveryEvidence"("verificationId");

-- CreateIndex
CREATE INDEX "DeliveryEvidence_dispatchId_uploadedById_idx" ON "DeliveryEvidence"("dispatchId", "uploadedById");

-- CreateIndex
CREATE INDEX "DeliveryDiscrepancy_dispatchId_status_idx" ON "DeliveryDiscrepancy"("dispatchId", "status");

-- CreateIndex
CREATE INDEX "DeliveryDiscrepancy_dispatchItemId_discrepancyType_status_idx" ON "DeliveryDiscrepancy"("dispatchItemId", "discrepancyType", "status");

-- CreateIndex
CREATE INDEX "DeliveryDiscrepancy_createdAt_id_idx" ON "DeliveryDiscrepancy"("createdAt", "id");

-- CreateIndex
CREATE INDEX "DispatchEvent_dispatchId_createdAt_id_idx" ON "DispatchEvent"("dispatchId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "DispatchEvent_eventType_createdAt_idx" ON "DispatchEvent"("eventType", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DispatchMutation_actorId_idempotencyKey_key" ON "DispatchMutation"("actorId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "FieldAssignment" ADD CONSTRAINT "FieldAssignment_officerId_fkey" FOREIGN KEY ("officerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldAssignment" ADD CONSTRAINT "FieldAssignment_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldAssignment" ADD CONSTRAINT "FieldAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ResourceCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLocation" ADD CONSTRAINT "InventoryLocation_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryBatch" ADD CONSTRAINT "InventoryBatch_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryBatch" ADD CONSTRAINT "InventoryBatch_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "InventoryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryStock" ADD CONSTRAINT "InventoryStock_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryStock" ADD CONSTRAINT "InventoryStock_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "InventoryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryStock" ADD CONSTRAINT "InventoryStock_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "InventoryBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "InventoryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "InventoryBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RescueOperation" ADD CONSTRAINT "RescueOperation_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RescueOperation" ADD CONSTRAINT "RescueOperation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationTeam" ADD CONSTRAINT "OperationTeam_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "RescueOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationTeam" ADD CONSTRAINT "OperationTeam_rescueTeamId_fkey" FOREIGN KEY ("rescueTeamId") REFERENCES "RescueTeam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceRequest" ADD CONSTRAINT "ResourceRequest_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "RescueOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceRequest" ADD CONSTRAINT "ResourceRequest_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceRequest" ADD CONSTRAINT "ResourceRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Allocation" ADD CONSTRAINT "Allocation_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "RescueOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Allocation" ADD CONSTRAINT "Allocation_rescueTeamId_fkey" FOREIGN KEY ("rescueTeamId") REFERENCES "RescueTeam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Allocation" ADD CONSTRAINT "Allocation_allocatedById_fkey" FOREIGN KEY ("allocatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationItem" ADD CONSTRAINT "AllocationItem_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "Allocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationItem" ADD CONSTRAINT "AllocationItem_resourceRequestId_fkey" FOREIGN KEY ("resourceRequestId") REFERENCES "ResourceRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationItem" ADD CONSTRAINT "AllocationItem_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationItem" ADD CONSTRAINT "AllocationItem_inventoryLocationId_fkey" FOREIGN KEY ("inventoryLocationId") REFERENCES "InventoryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationItem" ADD CONSTRAINT "AllocationItem_inventoryBatchId_fkey" FOREIGN KEY ("inventoryBatchId") REFERENCES "InventoryBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationEvent" ADD CONSTRAINT "AllocationEvent_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "Allocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationEvent" ADD CONSTRAINT "AllocationEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationMutation" ADD CONSTRAINT "AllocationMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispatch" ADD CONSTRAINT "Dispatch_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "Allocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispatch" ADD CONSTRAINT "Dispatch_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "RescueOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispatch" ADD CONSTRAINT "Dispatch_rescueTeamId_fkey" FOREIGN KEY ("rescueTeamId") REFERENCES "RescueTeam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispatch" ADD CONSTRAINT "Dispatch_destinationAreaId_fkey" FOREIGN KEY ("destinationAreaId") REFERENCES "Area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispatch" ADD CONSTRAINT "Dispatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispatch" ADD CONSTRAINT "Dispatch_dispatchedById_fkey" FOREIGN KEY ("dispatchedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchItem" ADD CONSTRAINT "DispatchItem_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "Dispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchItem" ADD CONSTRAINT "DispatchItem_allocationItemId_fkey" FOREIGN KEY ("allocationItemId") REFERENCES "AllocationItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchItem" ADD CONSTRAINT "DispatchItem_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchItem" ADD CONSTRAINT "DispatchItem_inventoryLocationId_fkey" FOREIGN KEY ("inventoryLocationId") REFERENCES "InventoryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchItem" ADD CONSTRAINT "DispatchItem_inventoryBatchId_fkey" FOREIGN KEY ("inventoryBatchId") REFERENCES "InventoryBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryVerification" ADD CONSTRAINT "DeliveryVerification_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "Dispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryVerification" ADD CONSTRAINT "DeliveryVerification_officerId_fkey" FOREIGN KEY ("officerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryVerification" ADD CONSTRAINT "DeliveryVerification_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryVerificationItem" ADD CONSTRAINT "DeliveryVerificationItem_verificationId_fkey" FOREIGN KEY ("verificationId") REFERENCES "DeliveryVerification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryVerificationItem" ADD CONSTRAINT "DeliveryVerificationItem_dispatchItemId_fkey" FOREIGN KEY ("dispatchItemId") REFERENCES "DispatchItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEvidence" ADD CONSTRAINT "DeliveryEvidence_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "Dispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEvidence" ADD CONSTRAINT "DeliveryEvidence_verificationId_fkey" FOREIGN KEY ("verificationId") REFERENCES "DeliveryVerification"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEvidence" ADD CONSTRAINT "DeliveryEvidence_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryDiscrepancy" ADD CONSTRAINT "DeliveryDiscrepancy_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "Dispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryDiscrepancy" ADD CONSTRAINT "DeliveryDiscrepancy_dispatchItemId_fkey" FOREIGN KEY ("dispatchItemId") REFERENCES "DispatchItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryDiscrepancy" ADD CONSTRAINT "DeliveryDiscrepancy_verificationId_fkey" FOREIGN KEY ("verificationId") REFERENCES "DeliveryVerification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryDiscrepancy" ADD CONSTRAINT "DeliveryDiscrepancy_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryDiscrepancy" ADD CONSTRAINT "DeliveryDiscrepancy_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchEvent" ADD CONSTRAINT "DispatchEvent_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "Dispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchEvent" ADD CONSTRAINT "DispatchEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchMutation" ADD CONSTRAINT "DispatchMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
