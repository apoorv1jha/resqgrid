import "server-only";
import { prisma } from "@/lib/prisma";
import { assertRole } from "@/lib/policy";
import { lockedWrite, audit } from "./locked-write";
import type { Actor } from "./users";
import type { BulletinKind } from "@/features/public-information/kinds";

export type BulletinInput = {
  kind: BulletinKind;
  title: string;
  details: string;
  district: string;
  source: string;
  phone: string | null;
  value: number | null;
  expiresAt: Date | null;
};

export function publishedBulletins(now = new Date()) {
  return prisma.publicBulletin.findMany({
    where: {
      publishedAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      kind: true,
      title: true,
      details: true,
      district: true,
      source: true,
      phone: true,
      value: true,
      publishedAt: true,
    },
  });
}

export function staffBulletins() {
  return prisma.publicBulletin.findMany({
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
}

export function saveBulletin(
  actor: Actor,
  existing: { id: string; revision: Date } | null,
  input: BulletinInput,
) {
  assertRole(actor.role, "ADMIN", "AUTHORITY");
  return lockedWrite(actor, actor.role, async (tx) => {
    const data = { ...input, publishedAt: null };
    let id: string;
    if (existing) {
      const updated = await tx.publicBulletin.updateMany({
        where: { id: existing.id, updatedAt: existing.revision },
        data,
      });
      if (!updated.count) return false;
      id = existing.id;
    } else {
      id = (await tx.publicBulletin.create({ data })).id;
    }
    await audit(tx, actor, "PUBLIC_BULLETIN_SAVED", "PublicBulletin", id, {
      kind: input.kind,
    });
    return true;
  });
}

export function setBulletinPublication(
  actor: Actor,
  id: string,
  revision: Date,
  publish: boolean,
) {
  assertRole(actor.role, "ADMIN", "AUTHORITY");
  return lockedWrite(actor, actor.role, async (tx) => {
    const now = new Date();
    const item = await tx.publicBulletin.findUnique({ where: { id } });
    if (!item) return "missing";
    if (item.updatedAt.getTime() !== revision.getTime()) return "changed";
    if (publish && item.expiresAt && item.expiresAt <= now) return "expired";
    if (publish === Boolean(item.publishedAt)) return "unchanged";
    await tx.publicBulletin.update({
      where: { id },
      data: { publishedAt: publish ? now : null },
    });
    await audit(
      tx,
      actor,
      publish ? "PUBLIC_BULLETIN_PUBLISHED" : "PUBLIC_BULLETIN_WITHDRAWN",
      "PublicBulletin",
      id,
      { kind: item.kind },
    );
    return publish ? "published" : "withdrawn";
  });
}
