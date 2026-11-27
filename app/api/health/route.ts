export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { getEnv } from "@/lib/env";
import { dataResponse, apiError, AppError } from "@/lib/errors";

function safeErrorCode(error: unknown) {
  if (typeof error !== "object" || error === null) return "unknown";
  const code =
    "code" in error && typeof error.code === "string"
      ? error.code
      : "errorCode" in error && typeof error.errorCode === "string"
        ? error.errorCode
        : "unknown";
  return /^[A-Za-z0-9_]{1,40}$/.test(code) ? code : "unknown";
}

export async function GET() {
  try {
    getEnv();
    await prisma.$queryRaw`SELECT 1`;
    return dataResponse({ status: "ok", database: "connected" });
  } catch (error) {
    console.error(`Readiness probe failed (${safeErrorCode(error)}).`);
    return apiError(new AppError(503, "UNAVAILABLE", "Service is not ready."));
  }
}
