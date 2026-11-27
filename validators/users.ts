import { z } from "zod";
export const roleSchema = z.enum(["ADMIN", "AUTHORITY", "GROUND_OFFICER"]);
export const emailSchema = z.email().trim().toLowerCase().max(254);
export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(72)
  .refine(
    (v) => new TextEncoder().encode(v).length <= 72,
    "Use no more than 72 UTF-8 bytes.",
  );
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
});
export const createUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: emailSchema,
    password: passwordSchema,
    role: roleSchema,
    isActive: z.boolean().default(true),
  })
  .strict();
export const updateUserSchema = createUserSchema
  .extend({ isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one change.");
export const recordIdSchema = z.uuid("Invalid record ID.").toLowerCase();
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).default(""),
  role: roleSchema.optional(),
});
