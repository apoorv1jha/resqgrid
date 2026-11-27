import { describe, expect, test } from "bun:test";
import {
  activeMessages,
  readCap,
  readRss,
  type CapMessage,
} from "../../lib/flood-alerts/cap";
import {
  insidePolygon,
  matchesDistrict,
  matchesWarningArea,
} from "../../lib/flood-alerts/geography";

const issued = "2026-06-01T10:00:00+05:30";
const later = "2026-06-01T10:05:00+05:30";
const current = Date.parse("2026-06-01T10:10:00+05:30");
const origin =
  "https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=1";

function message({
  id = "1",
  type = "Alert",
  sent = issued,
  status = "Actual",
  refs = "",
  event = "Flood",
  expires = "2026-06-01T11:00:00+05:30",
} = {}) {
  return readCap(
    `<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>${id}</identifier><sender>CWC</sender><sent>${sent}</sent>
    <status>${status}</status><scope>Public</scope>
    <msgType>${type}</msgType><references>${refs}</references>
    <info><language>en-IN</language><event>${event}</event><headline>River warning</headline>
    <expires>${expires}</expires><area><areaDesc>Balasore district of Odisha</areaDesc>
    <polygon>21.4,86.8 21.6,86.8 21.6,87.1 21.4,87.1 21.4,86.8</polygon>
    </area></info></alert>`,
    origin,
  );
}

describe("official flood alerts", () => {
  test("filters non-flood and exercise messages", () => {
    expect(message({ event: "Heavy Rain" })).toBeNull();
    expect(message({ status: "Exercise" })).toBeNull();
  });

  test("processes updates and cancellations regardless of ingestion order", () => {
    const issue = message()!;
    const update = message({
      id: "2",
      type: "Update",
      sent: later,
      refs: `CWC,1,${issued}`,
    })!;
    const cancel = message({
      id: "3",
      type: "Cancel",
      sent: later,
      refs: `CWC,2,${later}`,
    })!;
    expect(
      activeMessages([update, issue], current).map((row) => row.key),
    ).toEqual([update.key]);
    expect(activeMessages([cancel, issue, update], current)).toEqual([]);
  });

  test("uses expiry and matches official polygons and district descriptions", () => {
    const issue = message() as CapMessage;
    const area = issue.warning!.areas[0];
    expect(matchesWarningArea([86.9, 21.5], area)).toBe(true);
    expect(matchesWarningArea([81.9, 21.5], area)).toBe(false);
    expect(
      matchesDistrict(area.description, {
        district: "Balasore",
        state: "Odisha",
      }),
    ).toBe(true);
    expect(
      matchesDistrict("Jalaka, Station, Balasore, Odisha", {
        district: "Balasore",
        state: "Other",
      }),
    ).toBe(false);
    expect(
      activeMessages([issue], Date.parse(issue.warning!.expiresAt!)),
    ).toEqual([]);
    expect(
      insidePolygon(
        [1.5, 1.5],
        [
          [
            [0, 0],
            [3, 0],
            [3, 3],
            [0, 3],
            [0, 0],
          ],
          [
            [1, 1],
            [2, 1],
            [2, 2],
            [1, 2],
            [1, 1],
          ],
        ],
      ),
    ).toBe(false);
  });

  test("accepts only official document links and rejects external XML definitions", () => {
    expect(
      readRss(
        `<rss><channel><item><link>${origin}</link></item></channel></rss>`,
      ).has("1"),
    ).toBe(true);
    expect(() =>
      readRss(
        "<rss><channel><item><link>https://example.com/?identifier=1</link></item></channel></rss>",
      ),
    ).toThrow();
    expect(() =>
      readRss(
        '<!DOCTYPE rss [<!ENTITY extra "ignored">]><rss><channel/></rss>',
      ),
    ).toThrow();
  });
});
