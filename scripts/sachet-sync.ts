import { PrismaClient } from "@prisma/client";
import { syncInterval, syncSachet } from "../lib/flood-alerts/sync";

const prisma = new PrismaClient();
const watch = process.argv.includes("--watch");

async function main() {
  try {
    do {
      try {
        const result = await syncSachet(prisma);
        console.log("Official flood feed", result);
        if (!watch && result.state === "partial") process.exitCode = 1;
      } catch (error) {
        console.error(
          "Official flood feed sync failed.",
          error instanceof Error ? error.name : "Unknown error",
        );
        if (!watch) process.exitCode = 1;
      }
      if (watch)
        await new Promise<void>((resolve) => setTimeout(resolve, syncInterval));
    } while (watch);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
