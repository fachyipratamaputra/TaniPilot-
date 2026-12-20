-- CreateEnum
CREATE TYPE "AccountRole" AS ENUM ('ORCHARD_MANAGER');

-- CreateEnum
CREATE TYPE "CropType" AS ENUM ('CITRUS', 'MANGO', 'CRYSTAL_GUAVA', 'OTHER');

-- CreateEnum
CREATE TYPE "InventoryCategory" AS ENUM ('FERTILIZER', 'PESTICIDE', 'PLANT_CARE');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('IN', 'OUT_REALIZATION', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('VERIFIED', 'PENDING_REVIEW', 'SIMULATION_ONLY');

-- CreateEnum
CREATE TYPE "WorkType" AS ENUM ('FERTILIZATION', 'SPRAYING', 'INSPECTION', 'PRUNING', 'OTHER_CARE');

-- CreateEnum
CREATE TYPE "WorkScheduleStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ApprovalDecision" AS ENUM ('APPROVED', 'MODIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('USER', 'ASSISTANT', 'TOOL', 'SYSTEM');

-- CreateTable
CREATE TABLE "UserProfile" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "role" "AccountRole" NOT NULL DEFAULT 'ORCHARD_MANAGER',
    "avatarUrl" TEXT,
    "preferences" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Orchard" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "totalAreaHa" DOUBLE PRECISION,
    "primaryCrop" "CropType" NOT NULL DEFAULT 'CITRUS',
    "conditionNotes" TEXT,
    "isSimulation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Orchard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Block" (
    "id" UUID NOT NULL,
    "orchardId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "areaHa" DOUBLE PRECISION NOT NULL,
    "cropType" "CropType" NOT NULL DEFAULT 'CITRUS',
    "plantCount" INTEGER,
    "plantAgeMonths" INTEGER,
    "plantedAt" TIMESTAMP(3),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "conditionNotes" TEXT,
    "isSimulation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Block_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "productName" TEXT NOT NULL,
    "category" "InventoryCategory" NOT NULL,
    "activeIngredient" TEXT,
    "currentStock" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unit" TEXT NOT NULL,
    "minimumStock" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "isSimulation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "realizationId" UUID,
    "movementType" "MovementType" NOT NULL,
    "quantityChange" DOUBLE PRECISION NOT NULL,
    "balanceAfter" DOUBLE PRECISION NOT NULL,
    "referenceNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoseRule" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "targetCrop" "CropType" NOT NULL,
    "targetPestOrDisease" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "activeIngredient" TEXT,
    "doseAmount" DOUBLE PRECISION NOT NULL,
    "doseUnit" TEXT NOT NULL,
    "applicationMethod" TEXT NOT NULL,
    "sourceReference" TEXT NOT NULL,
    "safetyNotes" TEXT,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "isSimulation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoseRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Detection" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "suspectedIssue" TEXT,
    "visualSymptoms" TEXT[],
    "followUpAdvice" TEXT,
    "confidenceScore" DOUBLE PRECISION,
    "confidenceNote" TEXT,
    "rawModelSummary" JSONB,
    "isSimulation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Detection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkSchedule" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "inventoryItemId" UUID,
    "doseRuleId" UUID,
    "title" TEXT NOT NULL,
    "workType" "WorkType" NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "plannedQuantity" DOUBLE PRECISION,
    "plannedUnit" TEXT,
    "recommendationReason" TEXT,
    "weatherContext" JSONB,
    "limitations" TEXT,
    "generatedByAi" BOOLEAN NOT NULL DEFAULT false,
    "status" "WorkScheduleStatus" NOT NULL DEFAULT 'DRAFT',
    "isSimulation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Approval" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "workScheduleId" UUID NOT NULL,
    "decision" "ApprovalDecision" NOT NULL,
    "decisionNotes" TEXT,
    "snapshotPlan" JSONB,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Approval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkRealization" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "workScheduleId" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "actualDate" TIMESTAMP(3) NOT NULL,
    "actualQuantityUsed" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "quantityUnit" TEXT,
    "observations" TEXT,
    "notes" TEXT,
    "photoStoragePath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkRealization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "summaryData" JSONB NOT NULL,
    "generatedByAi" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIConversation" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIMessage" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "role" "MessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "actorType" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_email_key" ON "UserProfile"("email");

-- CreateIndex
CREATE INDEX "Orchard_ownerId_idx" ON "Orchard"("ownerId");

-- CreateIndex
CREATE INDEX "Orchard_ownerId_isSimulation_idx" ON "Orchard"("ownerId", "isSimulation");

-- CreateIndex
CREATE INDEX "Block_orchardId_idx" ON "Block"("orchardId");

-- CreateIndex
CREATE INDEX "Block_ownerId_idx" ON "Block"("ownerId");

-- CreateIndex
CREATE INDEX "Block_ownerId_isSimulation_idx" ON "Block"("ownerId", "isSimulation");

-- CreateIndex
CREATE INDEX "InventoryItem_ownerId_idx" ON "InventoryItem"("ownerId");

-- CreateIndex
CREATE INDEX "InventoryItem_ownerId_category_idx" ON "InventoryItem"("ownerId", "category");

-- CreateIndex
CREATE INDEX "InventoryItem_ownerId_isSimulation_idx" ON "InventoryItem"("ownerId", "isSimulation");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_realizationId_key" ON "StockMovement"("realizationId");

-- CreateIndex
CREATE INDEX "StockMovement_ownerId_idx" ON "StockMovement"("ownerId");

-- CreateIndex
CREATE INDEX "StockMovement_itemId_idx" ON "StockMovement"("itemId");

-- CreateIndex
CREATE INDEX "DoseRule_ownerId_idx" ON "DoseRule"("ownerId");

-- CreateIndex
CREATE INDEX "DoseRule_ownerId_verificationStatus_idx" ON "DoseRule"("ownerId", "verificationStatus");

-- CreateIndex
CREATE INDEX "DoseRule_ownerId_isSimulation_idx" ON "DoseRule"("ownerId", "isSimulation");

-- CreateIndex
CREATE INDEX "Detection_ownerId_idx" ON "Detection"("ownerId");

-- CreateIndex
CREATE INDEX "Detection_blockId_idx" ON "Detection"("blockId");

-- CreateIndex
CREATE INDEX "WorkSchedule_ownerId_idx" ON "WorkSchedule"("ownerId");

-- CreateIndex
CREATE INDEX "WorkSchedule_blockId_idx" ON "WorkSchedule"("blockId");

-- CreateIndex
CREATE INDEX "WorkSchedule_status_idx" ON "WorkSchedule"("status");

-- CreateIndex
CREATE INDEX "Approval_ownerId_idx" ON "Approval"("ownerId");

-- CreateIndex
CREATE INDEX "Approval_workScheduleId_idx" ON "Approval"("workScheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkRealization_workScheduleId_key" ON "WorkRealization"("workScheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkRealization_idempotencyKey_key" ON "WorkRealization"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WorkRealization_ownerId_idx" ON "WorkRealization"("ownerId");

-- CreateIndex
CREATE INDEX "Report_ownerId_idx" ON "Report"("ownerId");

-- CreateIndex
CREATE INDEX "AIConversation_ownerId_idx" ON "AIConversation"("ownerId");

-- CreateIndex
CREATE INDEX "AIMessage_conversationId_idx" ON "AIMessage"("conversationId");

-- CreateIndex
CREATE INDEX "AuditLog_ownerId_idx" ON "AuditLog"("ownerId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "Orchard" ADD CONSTRAINT "Orchard_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Block" ADD CONSTRAINT "Block_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Block" ADD CONSTRAINT "Block_orchardId_fkey" FOREIGN KEY ("orchardId") REFERENCES "Orchard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_realizationId_fkey" FOREIGN KEY ("realizationId") REFERENCES "WorkRealization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoseRule" ADD CONSTRAINT "DoseRule_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Detection" ADD CONSTRAINT "Detection_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Detection" ADD CONSTRAINT "Detection_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "Block"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSchedule" ADD CONSTRAINT "WorkSchedule_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSchedule" ADD CONSTRAINT "WorkSchedule_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "Block"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSchedule" ADD CONSTRAINT "WorkSchedule_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSchedule" ADD CONSTRAINT "WorkSchedule_doseRuleId_fkey" FOREIGN KEY ("doseRuleId") REFERENCES "DoseRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Approval" ADD CONSTRAINT "Approval_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Approval" ADD CONSTRAINT "Approval_workScheduleId_fkey" FOREIGN KEY ("workScheduleId") REFERENCES "WorkSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRealization" ADD CONSTRAINT "WorkRealization_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRealization" ADD CONSTRAINT "WorkRealization_workScheduleId_fkey" FOREIGN KEY ("workScheduleId") REFERENCES "WorkSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIConversation" ADD CONSTRAINT "AIConversation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIMessage" ADD CONSTRAINT "AIMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AIConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
