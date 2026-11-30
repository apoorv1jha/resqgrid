import { PrismaClient } from "@prisma/client";
import { handleSchedule } from "@vercel/schedules";
import { processPendingClusters } from "../lib/rescue/cluster-work";

const db = new PrismaClient();

export const POST = handleSchedule(async () => {
  await processPendingClusters(db);
});
