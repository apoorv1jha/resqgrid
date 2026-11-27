import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function apiError(error: unknown) {
  const requestId = crypto.randomUUID();
  let status = 500,
    code = "INTERNAL_ERROR",
    message = "Something went wrong. Please try again.";
  let details: unknown;
  if (error instanceof AppError) {
    ({ status, code, message } = error);
  } else if (error instanceof ZodError) {
    status = 422;
    code = "VALIDATION_ERROR";
    message = "Check the submitted fields.";
    details = error.flatten();
  } else if (error instanceof SyntaxError) {
    status = 422;
    code = "INVALID_JSON";
    message = "A valid JSON body is required.";
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      status = 409;
      code = "CONFLICT";
      message = "A record with these details already exists.";
    } else if (error.code === "P2025") {
      status = 404;
      code = "NOT_FOUND";
      message = "Record not found.";
    }
  }
  if (status === 500)
    console.error("Request failed", {
      requestId,
      type: error instanceof Error ? error.name : "Unknown",
      ...(error instanceof Prisma.PrismaClientKnownRequestError
        ? { databaseErrorCode: error.code }
        : {}),
    });
  return Response.json(
    { error: { code, message, ...(details ? { details } : {}) }, requestId },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
export function dataResponse(data: unknown, status = 200, meta?: unknown) {
  return Response.json(
    { data, ...(meta ? { meta } : {}), requestId: crypto.randomUUID() },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
