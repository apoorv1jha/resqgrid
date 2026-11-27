import { Prisma, type PrismaClient } from "@prisma/client";
import {
  documentUrl,
  readCap,
  readRss,
  RSS_URL,
  validUntil,
  type CapMessage,
} from "./cap";

export const feedId = "ndma-sachet";
export const syncInterval = 5 * 60_000;
const documentRecheck = 30 * 60_000;

type CachedDocument = {
  etag: string | null;
  xml: string;
  checkedAt: number;
  rssDate: string;
};
type Documents = Record<string, CachedDocument>;

async function fetchXml(url: string, etag?: string | null) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8_000),
    redirect: "error",
    headers: {
      accept: "application/xml, text/xml",
      ...(etag ? { "If-None-Match": etag } : {}),
    },
  });
  if (response.status === 304) return { unchanged: true as const };
  if (!response.ok || !response.body)
    throw new Error(`SACHET returned HTTP ${response.status}.`);
  const reader = response.body.getReader();
  let bytes = 0;
  let xml = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 1_000_000) {
      await reader.cancel();
      throw new Error("SACHET XML exceeded the expected size.");
    }
    xml += decoder.decode(value, { stream: true });
  }
  return {
    unchanged: false as const,
    xml: xml + decoder.decode(),
    etag: response.headers.get("etag"),
  };
}

export async function syncSachet(db: PrismaClient, now = new Date()) {
  await db.officialFloodFeed.createMany({
    data: [{ id: feedId, documents: {}, messages: [] }],
    skipDuplicates: true,
  });
  const leaseToken = crypto.randomUUID();
  const lease = await db.officialFloodFeed.updateMany({
    where: {
      id: feedId,
      OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } }],
    },
    data: { leaseToken, leaseExpiresAt: new Date(now.getTime() + 10 * 60_000) },
  });
  if (!lease.count) return { state: "busy" } as const;
  const where = { id: feedId, leaseToken };
  try {
    const previous = await db.officialFloodFeed.findUniqueOrThrow({
      where: { id: feedId },
    });
    const documents = previous.documents as unknown as Documents;
    const messages = new Map(
      (previous.messages as unknown as CapMessage[]).map((message) => [
        message.key,
        message,
      ]),
    );
    const feed = await fetchXml(RSS_URL);
    if (feed.unchanged)
      throw new Error("SACHET returned an unexpected unchanged RSS response.");
    const items = [...readRss(feed.xml)];
    let next = 0;
    let failures = 0;
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        while (next < items.length) {
          const [id, rssDate] = items[next++];
          const cached = documents[id];
          if (
            cached &&
            cached.rssDate === rssDate &&
            now.getTime() - cached.checkedAt < documentRecheck
          )
            continue;
          try {
            const url = documentUrl(id);
            const result = await fetchXml(url, cached?.etag);
            if (result.unchanged && !cached)
              throw new Error("SACHET returned an uncached document.");
            const xml = result.unchanged ? cached.xml : result.xml;
            const etag = result.unchanged ? cached.etag : result.etag;
            const message = readCap(xml, url);
            if (message) messages.set(message.key, message);
            documents[id] = { xml, etag, checkedAt: now.getTime(), rssDate };
          } catch {
            failures += 1;
          }
        }
      }),
    );
    const stillListed = Object.fromEntries(
      items.flatMap(([id]) => (documents[id] ? [[id, documents[id]]] : [])),
    );
    const retentionCutoff = now.getTime() - 7 * 24 * 60 * 60_000;
    const retained = [...messages.values()].filter(
      (message) =>
        validUntil(message) > retentionCutoff ||
        Date.parse(message.sentAt) > retentionCutoff,
    );
    // Keep older updates and cancellations while a referenced warning is still valid.
    const liveKeys = new Set(
      retained
        .filter(
          (message) => message.warning && validUntil(message) > now.getTime(),
        )
        .map((message) => message.key),
    );
    for (const message of messages.values()) {
      if (
        message.references.some((key) => liveKeys.has(key)) &&
        !retained.includes(message)
      )
        retained.push(message);
    }
    await db.officialFloodFeed.updateMany({
      where,
      data: {
        documents: stillListed as Prisma.InputJsonValue,
        messages: retained as Prisma.InputJsonValue,
        ...(failures
          ? { lastFailureAt: new Date() }
          : { lastSuccessAt: new Date(), lastFailureAt: null }),
        leaseToken: null,
        leaseExpiresAt: null,
      },
    });
    return {
      state: failures ? "partial" : "synced",
      documents: items.length,
      failures,
    } as const;
  } catch (error) {
    await db.officialFloodFeed.updateMany({
      where,
      data: {
        lastFailureAt: new Date(),
        leaseToken: null,
        leaseExpiresAt: null,
      },
    });
    throw error;
  }
}
