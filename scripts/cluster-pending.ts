import { PrismaClient } from "@prisma/client";
import { processPendingClusters } from "../lib/rescue/cluster-work";

const db = new PrismaClient();
processPendingClusters(db)
  .catch((error) => {
    console.error("Pending SOS grouping failed", error instanceof Error ? error.name : "Unknown");
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
