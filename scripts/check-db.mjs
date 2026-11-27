import nextEnv from "@next/env";
import { PrismaClient } from "@prisma/client";

nextEnv.loadEnvConfig(process.cwd(), process.argv[2] === "development");

if (!/^postgres(?:ql)?:\/\//.test(process.env.DATABASE_URL ?? "")) {
  console.error(
    "Server startup blocked. Set DATABASE_URL to a PostgreSQL connection URL.",
  );
  process.exit(1);
}

const prisma = new PrismaClient();
const timeout = setTimeout(() => {
  console.error("Server startup blocked. The PostgreSQL connection check timed out.");
  process.exit(1);
}, 10_000);

try {
  await prisma.$queryRaw`SELECT 1`;
} catch (error) {
  const code =
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Za-z0-9_]{1,40}$/.test(error.code)
      ? ` (code ${error.code})`
      : "";
  console.error(
    `Server startup blocked. Could not connect to PostgreSQL. Check that it is running and DATABASE_URL is correct.${code}`,
  );
  process.exitCode = 1;
} finally {
  try {
    await prisma.$disconnect();
  } finally {
    clearTimeout(timeout);
  }
}
