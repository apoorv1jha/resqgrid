ALTER TABLE "CitizenRescueRequest" ADD COLUMN "submissionId" UUID, ADD COLUMN "submissionHash" TEXT;
CREATE UNIQUE INDEX "CitizenRescueRequest_submissionId_key" ON "CitizenRescueRequest"("submissionId");
