import "server-only";
import { PrismaClient } from "@prisma/client";
const globalDb = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = globalDb.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalDb.prisma = prisma;

// Shared by writes that depend on the acting administrator’s current role.
export const adminWriteLock = "user-administration";
