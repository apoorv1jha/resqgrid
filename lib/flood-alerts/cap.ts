import { SaxesParser } from "saxes";

type XmlNode = { name: string; text: string; children: XmlNode[] };

export type Point = [longitude: number, latitude: number];
export type AlertArea = {
  description: string;
  polygons: Point[][];
  circles: { center: Point; radius: number }[];
};
export type FloodWarning = {
  headline: string;
  details: string;
  instructions: string;
  severity: string;
  certainty: string;
  effectiveAt: string;
  expiresAt: string | null;
  areas: AlertArea[];
};
export type CapMessage = {
  key: string;
  sender: string;
  sentAt: string;
  references: string[];
  origin: string;
  warning: FloodWarning | null;
};

export const RSS_URL =
  "https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml";
const CAP_PATH = "/cap_public_website/FetchXMLFile";
const CAP_ORIGIN = "https://sachet.ndma.gov.in";
export const fallbackValidity = 6 * 60 * 60 * 1000;

export function documentUrl(id: string) {
  return `${CAP_ORIGIN}${CAP_PATH}?identifier=${encodeURIComponent(id)}`;
}

function parseXml(input: string) {
  const root: XmlNode = { name: "", text: "", children: [] };
  const stack = [root];
  const parser = new SaxesParser({ xmlns: true });
  parser.on("doctype", () => {
    throw new Error("Unexpected XML document type.");
  });
  parser.on("opentag", (tag) => {
    if (stack.length > 32) throw new Error("XML has too many nested elements.");
    const node = { name: tag.local, text: "", children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  });
  const append = (text: string) => {
    stack[stack.length - 1].text += text;
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", () => {
    stack.pop();
  });
  parser.write(input).close();
  return root.children[0];
}

function children(node: XmlNode, name: string) {
  return node.children.filter((child) => child.name === name);
}

function value(node: XmlNode, name: string) {
  return children(node, name)[0]?.text.trim() ?? "";
}

export function readRss(input: string) {
  const root = parseXml(input);
  const channel =
    root?.name === "rss" ? children(root, "channel")[0] : undefined;
  if (!channel) throw new Error("Unexpected alert feed response.");
  const ids = new Map<string, string>();
  for (const entry of children(channel, "item")) {
    const url = new URL(value(entry, "link"));
    const id = url.searchParams.get("identifier") ?? "";
    if (
      url.origin !== CAP_ORIGIN ||
      url.pathname !== CAP_PATH ||
      !/^\d{1,40}$/.test(id)
    ) {
      throw new Error("Unexpected alert document link.");
    }
    ids.set(id, value(entry, "pubDate"));
  }
  if (ids.size > 200) throw new Error("Unexpected alert feed size.");
  return ids;
}

function date(value: string) {
  const timestamp = Date.parse(value);
  return /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
    Number.isFinite(timestamp)
    ? new Date(timestamp).toISOString()
    : null;
}

function coordinate(value: string): Point | null {
  const parts = value.split(",");
  const [lat, lon] = parts.map(Number);
  return parts.length === 2 &&
    parts.every((part) => part.trim() !== "") &&
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    Number.isFinite(lon) &&
    Math.abs(lon) <= 180
    ? [lon, lat]
    : null;
}

function readArea(area: XmlNode): AlertArea {
  const polygons = children(area, "polygon").flatMap((node) => {
    const ring = node.text.trim().split(/\s+/).map(coordinate);
    const first = ring[0];
    const last = ring[ring.length - 1];
    return ring.length >= 4 &&
      first &&
      last &&
      first[0] === last[0] &&
      first[1] === last[1] &&
      ring.every((point) => point !== null)
      ? [ring]
      : [];
  });
  const circles = children(area, "circle").flatMap((node) => {
    const [point, distance] = node.text.trim().split(/\s+/);
    const center = coordinate(point);
    const radius = Number(distance);
    return center && Number.isFinite(radius) && radius >= 0
      ? [{ center, radius }]
      : [];
  });
  return { description: value(area, "areaDesc"), polygons, circles };
}

export function readCap(input: string, origin: string): CapMessage | null {
  const alert = parseXml(input);
  if (alert?.name !== "alert") throw new Error("Unexpected CAP document.");
  if (value(alert, "status") !== "Actual" || value(alert, "scope") !== "Public")
    return null;
  const type = value(alert, "msgType");
  if (!["Alert", "Update", "Cancel"].includes(type)) return null;

  const sender = value(alert, "sender");
  const identifier = value(alert, "identifier");
  const sentAt = date(value(alert, "sent"));
  if (!sender || !identifier || !sentAt)
    throw new Error("Incomplete CAP message identity.");
  const references =
    type === "Alert"
      ? []
      : value(alert, "references")
          .split(/\s+/)
          .flatMap((ref) => {
            const [issuer, id, timestamp] = ref.split(",");
            const sent = date(timestamp ?? "");
            return issuer && id && sent
              ? [JSON.stringify([issuer, id, sent])]
              : [];
          });
  const message: CapMessage = {
    sender,
    sentAt,
    references,
    origin,
    warning: null,
    key: JSON.stringify([sender, identifier, sentAt]),
  };
  if (type === "Cancel") return message;

  const flood = children(alert, "info").filter((info) =>
    /\b(?:flood\w*|inundation)\b|बाढ़|প্লাবন|வெள்ளம்/i.test(value(info, "event")),
  );
  const info =
    flood.find((node) => /^en(?:-|$)/i.test(value(node, "language"))) ??
    flood[0];
  if (!info) return references.length ? message : null;

  const effectiveAt = date(value(info, "effective")) ?? sentAt;
  const expiresAt = date(value(info, "expires"));
  const areas = flood.flatMap((item) => children(item, "area").map(readArea));
  message.warning = {
    headline: value(info, "headline") || value(info, "event"),
    details: value(info, "description"),
    instructions: value(info, "instruction"),
    severity: value(info, "severity"),
    certainty: value(info, "certainty"),
    effectiveAt,
    expiresAt,
    areas,
  };
  return message;
}

export function validUntil(message: CapMessage) {
  return message.warning?.expiresAt
    ? Date.parse(message.warning.expiresAt)
    : Date.parse(message.sentAt) + fallbackValidity;
}

export function activeMessages(messages: CapMessage[], now: number) {
  const current = messages.filter(
    (message) => Date.parse(message.sentAt) <= now,
  );
  const superseded = new Set(current.flatMap((message) => message.references));
  return current
    .filter(
      (message) =>
        message.warning &&
        Date.parse(message.warning.effectiveAt) <= now &&
        validUntil(message) > now &&
        !superseded.has(message.key),
    )
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt));
}
