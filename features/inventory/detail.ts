import "server-only";
import { notFound } from "next/navigation";
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";

export async function inventoryPageDetail<T>(load: Promise<T>) {
  try {
    return await load;
  } catch (error) {
    if (
      error instanceof ZodError ||
      (error instanceof AppError && error.status === 404)
    )
      notFound();
    throw error;
  }
}
