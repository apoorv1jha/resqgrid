import "server-only";
import { z } from "zod";
const schema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(?:ql)?:\/\//),
  NEXTAUTH_SECRET: z.string().min(32),
  NEXTAUTH_URL: z.url(),
});
export function getEnv() {
  const result = schema.safeParse(process.env);
  if (!result.success)
    throw new Error(
      `Server configuration is incomplete: ${result.error.issues.map((i) => i.path.join(".")).join(", ")}`,
    );
  if (
    process.env.NODE_ENV === "production" &&
    new URL(result.data.NEXTAUTH_URL).protocol !== "https:"
  )
    throw new Error("Production authentication requires HTTPS.");
  return result.data;
}
