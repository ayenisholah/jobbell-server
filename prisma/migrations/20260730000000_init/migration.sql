CREATE TYPE "SourceKind" AS ENUM ('WWR_RSS', 'GREENHOUSE', 'LEVER', 'ASHBY', 'EMAIL_ALERT', 'JSON_LD', 'LINKEDIN_BROWSER', 'INDEED_BROWSER', 'WELLFOUND_BROWSER', 'JOBRIGHT_BROWSER', 'REMOTE_CO_BROWSER', 'REMOTE_OK');
CREATE TYPE "ScanStatus" AS ENUM ('RUNNING', 'COMPLETE', 'FAILED');
CREATE TYPE "MatchStatus" AS ENUM ('MATCHED', 'REJECTED', 'REVIEW');
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');
CREATE TYPE "ManualDecision" AS ENUM ('AUTO', 'ALLOW', 'REJECT');

CREATE TABLE "BotState" (
  "id" TEXT NOT NULL DEFAULT 'owner',
  "telegramOwnerId" TEXT NOT NULL,
  "telegramChatId" TEXT,
  "telegramUsername" TEXT,
  "paused" BOOLEAN NOT NULL DEFAULT false,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BotState_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Source" (
  "id" TEXT NOT NULL, "name" TEXT NOT NULL, "kind" "SourceKind" NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true, "config" JSONB NOT NULL DEFAULT '{}',
  "baselineAt" TIMESTAMP(3), "lastScanAt" TIMESTAMP(3),
  "nextScanAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "lockedUntil" TIMESTAMP(3),
  "failureCount" INTEGER NOT NULL DEFAULT 0, "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Source_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Company" (
  "id" TEXT NOT NULL, "normalizedName" TEXT NOT NULL, "displayName" TEXT NOT NULL,
  "website" TEXT, "countryCode" TEXT, "sizeMin" INTEGER, "sizeMax" INTEGER,
  "startupSignal" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Job" (
  "id" TEXT NOT NULL, "fingerprint" TEXT NOT NULL, "dedupeKey" TEXT NOT NULL, "companyId" TEXT NOT NULL,
  "title" TEXT NOT NULL, "normalizedTitle" TEXT NOT NULL, "location" TEXT NOT NULL,
  "description" TEXT NOT NULL, "applyUrl" TEXT NOT NULL, "canonicalUrl" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3), "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "timestampConfidence" TEXT NOT NULL,
  "remoteWorldwide" BOOLEAN NOT NULL, "stackTags" TEXT[], "matchScore" INTEGER NOT NULL,
  "matchStatus" "MatchStatus" NOT NULL, "matchReasons" TEXT[], "rejectionReasons" TEXT[],
  "manualDecision" "ManualDecision" NOT NULL DEFAULT 'AUTO', "manualReason" TEXT,
  CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "JobPolicy" (
  "id" TEXT NOT NULL, "config" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "JobPolicy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "JobSource" (
  "jobId" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "externalId" TEXT NOT NULL,
  "sourceUrl" TEXT NOT NULL, "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JobSource_pkey" PRIMARY KEY ("sourceId", "externalId")
);

CREATE TABLE "ScanRun" (
  "id" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "status" "ScanStatus" NOT NULL DEFAULT 'RUNNING',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "completedAt" TIMESTAMP(3),
  "collected" INTEGER NOT NULL DEFAULT 0, "matched" INTEGER NOT NULL DEFAULT 0, "error" TEXT,
  CONSTRAINT "ScanRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationDelivery" (
  "id" TEXT NOT NULL, "jobId" TEXT NOT NULL, "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0, "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastError" TEXT, "sentAt" TIMESTAMP(3),
  CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProcessedEmail" (
  "messageHash" TEXT NOT NULL, "sender" TEXT NOT NULL, "receivedAt" TIMESTAMP(3) NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProcessedEmail_pkey" PRIMARY KEY ("messageHash")
);

CREATE UNIQUE INDEX "BotState_telegramOwnerId_key" ON "BotState"("telegramOwnerId");
CREATE UNIQUE INDEX "Source_name_key" ON "Source"("name");
CREATE INDEX "Source_enabled_nextScanAt_lockedUntil_idx" ON "Source"("enabled", "nextScanAt", "lockedUntil");
CREATE UNIQUE INDEX "Company_normalizedName_key" ON "Company"("normalizedName");
CREATE UNIQUE INDEX "Job_fingerprint_key" ON "Job"("fingerprint");
CREATE UNIQUE INDEX "Job_dedupeKey_key" ON "Job"("dedupeKey");
CREATE INDEX "Job_firstSeenAt_idx" ON "Job"("firstSeenAt");
CREATE INDEX "Job_matchStatus_firstSeenAt_idx" ON "Job"("matchStatus", "firstSeenAt");
CREATE INDEX "JobSource_jobId_idx" ON "JobSource"("jobId");
CREATE INDEX "ScanRun_startedAt_idx" ON "ScanRun"("startedAt");
CREATE UNIQUE INDEX "NotificationDelivery_jobId_key" ON "NotificationDelivery"("jobId");
CREATE INDEX "NotificationDelivery_status_nextAttemptAt_idx" ON "NotificationDelivery"("status", "nextAttemptAt");

ALTER TABLE "Job" ADD CONSTRAINT "Job_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JobSource" ADD CONSTRAINT "JobSource_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JobSource" ADD CONSTRAINT "JobSource_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScanRun" ADD CONSTRAINT "ScanRun_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;
