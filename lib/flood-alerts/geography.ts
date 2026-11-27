import type { AlertArea, Point } from "./cap";

export type District = { district: string; state: string };

export function normalizeArea(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-IN")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

export function matchesDistrict(description: string, target: District) {
  const district = normalizeArea(target.district);
  const state = normalizeArea(target.state);
  if (!district) return false;
  const describedDistrict = description.match(
    /^(.+?)\s+district\s+of\s+(.+)$/i,
  );
  if (describedDistrict) {
    return (
      normalizeArea(describedDistrict[1]) === district &&
      (!state || normalizeArea(describedDistrict[2]) === state)
    );
  }
  const parts = description.split(/[,;]/).map(normalizeArea);
  return (
    parts.includes(district) &&
    (!state || (parts.length > 1 && parts.includes(state)))
  );
}

export function insideRing([x, y]: Point, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const cross = (x - xi) * (yj - yi) - (y - yi) * (xj - xi);
    if (
      Math.abs(cross) < 1e-10 &&
      x >= Math.min(xi, xj) &&
      x <= Math.max(xi, xj) &&
      y >= Math.min(yi, yj) &&
      y <= Math.max(yi, yj)
    )
      return true;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

export function insidePolygon(point: Point, polygon: Point[][]) {
  return (
    polygon.length > 0 &&
    insideRing(point, polygon[0]) &&
    !polygon.slice(1).some((ring) => insideRing(point, ring))
  );
}

function distanceKm([lon, lat]: Point, [otherLon, otherLat]: Point) {
  const radians = Math.PI / 180;
  const a =
    Math.sin(((otherLat - lat) * radians) / 2) ** 2 +
    Math.cos(lat * radians) *
      Math.cos(otherLat * radians) *
      Math.sin(((otherLon - lon) * radians) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function matchesWarningArea(point: Point, area: AlertArea) {
  return (
    area.polygons.some((polygon) => insideRing(point, polygon)) ||
    area.circles.some(
      (circle) => distanceKm(point, circle.center) <= circle.radius,
    )
  );
}
