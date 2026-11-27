import "server-only";
import { compare } from "bcryptjs";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { loginSchema } from "@/validators/users";
// Valid cost-12 dummy hash makes unknown-account and wrong-password checks comparable.
const dummyHash =
  "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6Ttx1t5M0CUfLHbIPwnM6VXpj8GzG";
export async function authenticate(credentials: unknown) {
  const parsed = loginSchema.safeParse(credentials);
  if (!parsed.success) return null;
  const { email, password } = parsed.data;
  const now = Date.now(),
    bucket = Math.floor(now / 900000);
  const id = createHash("sha256").update(`${email}:${bucket}`).digest("hex");
  const attempt = await prisma.loginAttempt.upsert({
    where: { id },
    create: { id, count: 1, expiresAt: new Date((bucket + 1) * 900000) },
    update: { count: { increment: 1 } },
  });
  // Old limiter buckets do not accumulate indefinitely.
  await prisma.loginAttempt.deleteMany({
    where: { expiresAt: { lt: new Date(now - 900000) } },
  });
  if (attempt.count > 10) return null;
  const user = await prisma.user.findUnique({ where: { email } });
  const matches = await compare(password, user?.passwordHash ?? dummyHash);
  if (!user || !matches || !user.isActive) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
