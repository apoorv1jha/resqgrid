import "server-only";
import type { Point } from "./cap";
import { insidePolygon, type District } from "./geography";

const districtService =
  "https://services2.arcgis.com/fQDJ6zNJPJ0yhFjv/arcgis/rest/services/IND_AdminBoundary/FeatureServer/2/query";
const query = new URLSearchParams({
  where: "1=1",
  outFields: "district,state",
  returnGeometry: "true",
  outSR: "4326",
  maxAllowableOffset: "0.003",
  geometryPrecision: "4",
  f: "geojson",
});

type Boundary = {
  properties: District;
  geometry:
    | { type: "Polygon"; coordinates: Point[][] }
    | { type: "MultiPolygon"; coordinates: Point[][][] };
};

let cached: { expires: number; features: Promise<Boundary[]> } | undefined;

function boundaries() {
  if (!cached || cached.expires <= Date.now()) {
    const features = fetch(`${districtService}?${query}`, {
      signal: AbortSignal.timeout(12_000),
    })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("District boundary service did not respond.");
        const body = await response.json();
        if (
          body?.type !== "FeatureCollection" ||
          !Array.isArray(body.features) ||
          !body.features.length
        )
          throw new Error("District boundaries were unavailable.");
        return body.features as Boundary[];
      })
      .catch((error) => {
        cached = undefined;
        throw error;
      });
    cached = { expires: Date.now() + 24 * 60 * 60_000, features };
  }
  return cached.features;
}

export async function resolveDistrict(point: Point): Promise<District | null> {
  // The boundary request is identical for every visitor. Coordinates stay in this request.
  const available = await boundaries();
  const matches = available.filter(({ geometry }) =>
    geometry?.type === "Polygon"
      ? insidePolygon(point, geometry.coordinates)
      : geometry?.type === "MultiPolygon" &&
        geometry.coordinates.some((polygon) => insidePolygon(point, polygon)),
  );
  if (matches.length !== 1) return null;
  const { district, state } = matches[0].properties;
  return district && state ? { district, state } : null;
}
