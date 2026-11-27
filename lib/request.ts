import "server-only";
import { AppError } from "./errors";
import { getEnv } from "./env";
export async function mutationBody(request: Request) {
  if (request.headers.get("origin") !== new URL(getEnv().NEXTAUTH_URL).origin)
    throw new AppError(
      403,
      "INVALID_ORIGIN",
      "Request origin is not permitted.",
    );
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new AppError(
      422,
      "INVALID_CONTENT_TYPE",
      "Send an application/json request.",
    );
  const text = await request.text();
  if (new TextEncoder().encode(text).length > 16384)
    throw new AppError(413, "BODY_TOO_LARGE", "Request body is too large.");
  return JSON.parse(text);
}
