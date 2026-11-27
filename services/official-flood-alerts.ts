import "server-only";
import { prisma } from "@/lib/prisma";
import {
  activeMessages,
  type CapMessage,
  type Point,
} from "@/lib/flood-alerts/cap";
import {
  matchesDistrict,
  matchesWarningArea,
  type District,
} from "@/lib/flood-alerts/geography";

type Scope = { district?: District; point?: Point; matched?: string[] };
const delayedAfter = 15 * 60_000;

export async function officialFloodAlerts(scope: Scope = {}) {
  const feed = await prisma.officialFloodFeed.findUnique({
    where: { id: "ndma-sachet" },
    select: { messages: true, lastSuccessAt: true, lastFailureAt: true },
  });
  const now = Date.now();
  const success = feed?.lastSuccessAt;
  const delayed =
    !success ||
    now - success.getTime() > delayedAfter ||
    Boolean(feed?.lastFailureAt && feed.lastFailureAt > success);
  const messages = activeMessages(
    (feed?.messages ?? []) as unknown as CapMessage[],
    now,
  );
  const exact = new Set(scope.matched);
  const matches = messages.flatMap(
    ({ key, sender, sentAt, origin, warning }) => {
      if (!warning) return [];
      const areaMatch =
        exact.has(key) ||
        Boolean(
          scope.point &&
          warning.areas.some((area) => matchesWarningArea(scope.point!, area)),
        );
      const districtMatch = Boolean(
        scope.district &&
        warning.areas.some(
          (area) =>
            (!scope.point || (!area.polygons.length && !area.circles.length)) &&
            matchesDistrict(area.description, scope.district!),
        ),
      );
      if (
        (scope.district || scope.point || scope.matched?.length) &&
        !areaMatch &&
        !districtMatch
      )
        return [];
      return [
        {
          key,
          sender,
          sentAt,
          origin,
          headline: warning.headline,
          details: warning.details,
          instructions: warning.instructions,
          severity: warning.severity,
          certainty: warning.certainty,
          expiresAt: warning.expiresAt,
          areas: [
            ...new Set(
              warning.areas.map((area) => area.description).filter(Boolean),
            ),
          ],
          match: areaMatch
            ? ("area" as const)
            : districtMatch
              ? ("district" as const)
              : null,
        },
      ];
    },
  );
  return {
    alerts: matches.slice(0, 12),
    total: matches.length,
    lastSync: success?.toISOString() ?? null,
    delayed,
  };
}
