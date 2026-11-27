"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/permissions";
import { recordIdSchema } from "@/validators/users";
import {
  saveBulletin,
  setBulletinPublication,
} from "@/services/public-information";
import { bulletinKinds, type BulletinKind } from "./kinds";

const inputSchema = z.object({
  id: z.union([recordIdSchema, z.literal("")]),
  kind: z.enum(Object.keys(bulletinKinds) as BulletinKind[]),
  revision: z.iso.datetime().or(z.literal("")),
  title: z.string().trim().min(3).max(100),
  details: z.string().trim().min(3).max(1500),
  district: z.string().trim().max(80),
  source: z.string().trim().min(3).max(120),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 ()-]{1,25}$/)
    .or(z.literal("")),
  value: z
    .string()
    .regex(/^\d{1,10}$/)
    .or(z.literal("")),
  expiry: z.iso.date().or(z.literal("")),
});

export async function savePublicInformation(
  _state: { error: string },
  form: FormData,
): Promise<{ error: string }> {
  const actor = await requireRole("ADMIN", "AUTHORITY");
  const input = inputSchema.safeParse(
    Object.fromEntries(
      Object.keys(inputSchema.shape).map((field) => [
        field,
        form.get(field) ?? "",
      ]),
    ),
  );
  if (!input.success) {
    const issue = input.error.issues[0];
    return {
      error: `Check the ${String(issue.path[0])} field. ${issue.message}`,
    };
  }
  const {
    id,
    revision,
    kind,
    title,
    details,
    district,
    source,
    phone,
    value,
    expiry,
  } = input.data;
  if (id && !revision) return { error: "Reopen this item before editing." };
  if (kind === "ALERT" && !expiry)
    return { error: "Set an expiry date for the alert." };
  if (kind === "CONTACT" && !phone)
    return { error: "Enter a public phone number." };
  if (kind === "STATISTIC" && (!value || Number(value) > 2_147_483_647)) {
    return { error: "Enter a whole number between 0 and 2,147,483,647." };
  }
  const expiresAt = expiry ? new Date(`${expiry}T00:00:00Z`) : null;
  if (expiresAt) expiresAt.setUTCDate(expiresAt.getUTCDate() + 1);

  try {
    const saved = await saveBulletin(
      actor,
      id ? { id, revision: new Date(revision) } : null,
      {
        kind,
        title,
        details,
        district,
        source,
        expiresAt,
        phone: kind === "CONTACT" ? phone : null,
        value: kind === "STATISTIC" ? Number(value) : null,
      },
    );
    if (!saved) return { error: "This item changed. Reopen it before saving." };
  } catch {
    return { error: "Could not save the draft. Try again." };
  }
  revalidatePath("/");
  redirect("/public-information?status=saved");
}

export async function changePublicInformationPublication(form: FormData) {
  const actor = await requireRole("ADMIN", "AUTHORITY");
  const id = recordIdSchema.safeParse(form.get("id"));
  const action = z.enum(["publish", "withdraw"]).safeParse(form.get("intent"));
  const revision = z.iso.datetime().safeParse(form.get("revision"));
  if (!id.success || !action.success || !revision.success)
    redirect("/public-information?status=invalid");
  let status: string;
  try {
    status = await setBulletinPublication(
      actor,
      id.data,
      new Date(revision.data),
      action.data === "publish",
    );
  } catch {
    status = "failed";
  }
  revalidatePath("/");
  redirect(`/public-information?status=${status}`);
}
