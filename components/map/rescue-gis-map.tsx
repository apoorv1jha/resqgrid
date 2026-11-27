"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  Crosshair,
  Layers,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  Shield,
  Users,
  Warehouse,
  Waves,
  X,
} from "lucide-react";
import {
  RIVER_GAUGE_STATIONS,
  riverGaugeStatus,
  type RiverGaugeStation,
} from "@/lib/rescue/river-gauges";

export type MapClusterNode = {
  id: string;
  clusterCode: string;
  title: string;
  district: string;
  centroidLat: number;
  centroidLng: number;
  spreadKm: number;
  requestCount: number;
  totalPeople: number;
  vulnerableCount: number;
  criticalCount: number;
  priorityScore: number;
  dominantCategory: string;
  status: string;
};

export type MapRequestPin = {
  id: string;
  trackingCode: string;
  latitude: number;
  longitude: number;
  district: string;
  category: string;
  urgency: string;
  peopleCount: number;
  status: string;
  addressLandmark?: string;
};

export type MapDepotPin = {
  id: string;
  name: string;
  code: string;
  district: string;
  latitude: number;
  longitude: number;
  distanceKm?: number;
  itemCount?: number;
};

export type MapTeamPin = {
  id: string;
  name: string;
  code: string;
  organizationType: string;
  operationalStatus: string;
  latitude: number;
  longitude: number;
  distanceKm?: number;
};

type Props = {
  mode: "picker" | "public" | "operator";
  height?: number;
  center?: { latitude: number; longitude: number };
  initialZoom?: number;
  pickedPoint?: { latitude: number; longitude: number } | null;
  onPickPoint?: (point: { latitude: number; longitude: number }) => void;
  clusters?: MapClusterNode[];
  requests?: MapRequestPin[];
  depots?: MapDepotPin[];
  teams?: MapTeamPin[];
  selectedClusterId?: string | null;
  onSelectCluster?: (clusterId: string) => void;
  selectedRequestId?: string | null;
  onSelectRequest?: (requestId: string) => void;
  highlightedVectors?: Array<{
    fromLat: number;
    fromLng: number;
    toLat: number;
    toLng: number;
    label: string;
    kind: "team" | "depot";
  }>;
};

const TILE_SIZE = 256;

function lngToWorldX(lng: number, zoom: number) {
  return ((lng + 180) / 360) * TILE_SIZE * 2 ** zoom;
}

function latToWorldY(lat: number, zoom: number) {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const rad = (clamped * Math.PI) / 180;
  const n = Math.log(Math.tan(Math.PI / 4 + rad / 2));
  return ((1 - n / Math.PI) / 2) * TILE_SIZE * 2 ** zoom;
}

function worldXToLng(x: number, zoom: number) {
  return (x / (TILE_SIZE * 2 ** zoom)) * 360 - 180;
}

function worldYToLat(y: number, zoom: number) {
  const n = Math.PI - (2 * Math.PI * y) / (TILE_SIZE * 2 ** zoom);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function metersPerPixel(lat: number, zoom: number) {
  return (
    (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom)
  );
}

function priorityTier(score: number) {
  if (score >= 75) return "critical";
  if (score >= 50) return "high";
  if (score >= 25) return "medium";
  return "low";
}

export function RescueGisMap({
  mode,
  height = 460,
  center = { latitude: 25.609, longitude: 85.137 },
  initialZoom = 12,
  pickedPoint = null,
  onPickPoint,
  clusters = [],
  requests = [],
  depots = [],
  teams = [],
  selectedClusterId = null,
  onSelectCluster,
  selectedRequestId = null,
  onSelectRequest,
  highlightedVectors = [],
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewCenter, setViewCenter] = useState(center);
  const [zoom, setZoom] = useState(initialZoom);
  const [viewport, setViewport] = useState({ width: 820, height });
  const [failedTiles, setFailedTiles] = useState<Record<string, boolean>>({});
  const [cursorCoords, setCursorCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [showLayers, setShowLayers] = useState({
    clusters: true,
    requests: true,
    depots: true,
    teams: true,
    rivers: mode !== "picker",
    tiles: true,
  });
  const [severityFilter, setSeverityFilter] = useState<
    "ALL" | "CRITICAL" | "HIGH" | "MODERATE"
  >("ALL");
  const [selectedRiver, setSelectedRiver] =
    useState<RiverGaugeStation | null>(null);

  const filteredClusters = useMemo(() => {
    if (severityFilter === "ALL") return clusters;
    if (severityFilter === "CRITICAL") {
      return clusters.filter((c) => c.priorityScore >= 75);
    }
    if (severityFilter === "HIGH") {
      return clusters.filter((c) => c.priorityScore >= 50);
    }
    return clusters.filter((c) => c.priorityScore >= 25);
  }, [clusters, severityFilter]);

  const filteredRequests = useMemo(() => {
    if (severityFilter === "ALL") return requests;
    if (severityFilter === "CRITICAL") {
      return requests.filter((r) => r.urgency === "CRITICAL");
    }
    if (severityFilter === "HIGH") {
      return requests.filter(
        (r) => r.urgency === "CRITICAL" || r.urgency === "HIGH",
      );
    }
    return requests.filter((r) => r.urgency !== "LOW");
  }, [requests, severityFilter]);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startWorldX: number;
    startWorldY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const syncSize = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };
    syncSize();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncSize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const centerWorldX = lngToWorldX(viewCenter.longitude, zoom);
  const centerWorldY = latToWorldY(viewCenter.latitude, zoom);

  const project = useCallback(
    (lat: number, lng: number) => {
      const wx = lngToWorldX(lng, zoom);
      const wy = latToWorldY(lat, zoom);
      return {
        x: Math.round((viewport.width / 2 + (wx - centerWorldX)) * 10) / 10,
        y: Math.round((viewport.height / 2 + (wy - centerWorldY)) * 10) / 10,
      };
    },
    [centerWorldX, centerWorldY, viewport.height, viewport.width, zoom],
  );

  const unproject = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const wx = centerWorldX + (px - rect.width / 2);
      const wy = centerWorldY + (py - rect.height / 2);
      return {
        lat: Number(worldYToLat(wy, zoom).toFixed(6)),
        lng: Number(worldXToLng(wx, zoom).toFixed(6)),
      };
    },
    [centerWorldX, centerWorldY, zoom],
  );

  const tiles = useMemo(() => {
    if (!showLayers.tiles) return [];
    const maxTile = 2 ** zoom;
    const topLeftWorldX = centerWorldX - viewport.width / 2;
    const topLeftWorldY = centerWorldY - viewport.height / 2;
    const minTileX = Math.floor(topLeftWorldX / TILE_SIZE);
    const maxTileX = Math.floor((topLeftWorldX + viewport.width) / TILE_SIZE);
    const minTileY = Math.max(0, Math.floor(topLeftWorldY / TILE_SIZE));
    const maxTileY = Math.min(
      maxTile - 1,
      Math.floor((topLeftWorldY + viewport.height) / TILE_SIZE),
    );

    const list: Array<{
      key: string;
      url: string;
      left: number;
      top: number;
    }> = [];

    for (let tx = minTileX; tx <= maxTileX; tx++) {
      const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        const key = `${zoom}/${wrappedX}/${ty}`;
        list.push({
          key: `${key}-${tx}`,
          url: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`,
          left: tx * TILE_SIZE - topLeftWorldX,
          top: ty * TILE_SIZE - topLeftWorldY,
        });
      }
    }
    return list;
  }, [centerWorldX, centerWorldY, showLayers.tiles, viewport.height, viewport.width, zoom]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button, [data-map-control]")) {
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      setViewport({ width: rect.width, height: rect.height });
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startWorldX: centerWorldX,
      startWorldY: centerWorldY,
      moved: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const coords = unproject(event.clientX, event.clientY);
    if (coords) setCursorCoords(coords);

    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    if (drag.moved) {
      const nextLat = worldYToLat(drag.startWorldY - dy, zoom);
      const nextLng = worldXToLng(drag.startWorldX - dx, zoom);
      setViewCenter({
        latitude: Math.max(-80, Math.min(80, nextLat)),
        longitude: Math.max(-180, Math.min(180, nextLng)),
      });
    }
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (!drag.moved && mode === "picker" && onPickPoint) {
      const coords = unproject(event.clientX, event.clientY);
      if (coords) {
        onPickPoint({ latitude: coords.lat, longitude: coords.lng });
      }
    }
  };

  const fitAllFeatures = () => {
    const points: Array<{ lat: number; lng: number }> = [
      ...clusters.map((c) => ({ lat: c.centroidLat, lng: c.centroidLng })),
      ...requests.map((r) => ({ lat: r.latitude, lng: r.longitude })),
      ...depots.map((d) => ({ lat: d.latitude, lng: d.longitude })),
      ...teams.map((t) => ({ lat: t.latitude, lng: t.longitude })),
    ];
    if (pickedPoint) {
      points.push({ lat: pickedPoint.latitude, lng: pickedPoint.longitude });
    }
    if (points.length === 0) return;
    const avgLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
    const avgLng = points.reduce((s, p) => s + p.lng, 0) / points.length;
    setViewCenter({ latitude: avgLat, longitude: avgLng });
  };

  const mpp = metersPerPixel(viewCenter.latitude, zoom);
  const scaleMeters = zoom >= 14 ? 500 : zoom >= 12 ? 2000 : zoom >= 10 ? 5000 : 20000;
  const scalePx = Math.max(40, Math.min(130, Math.round(scaleMeters / mpp)));
  const scaleLabel =
    scaleMeters >= 1000 ? `${scaleMeters / 1000} km` : `${scaleMeters} m`;

  return (
    <div className="gis-map-shell">
      <div
        ref={containerRef}
        className={`gis-map-viewport ${mode === "picker" ? "is-picker" : ""}`}
        style={{ height }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        role="region"
        aria-label={
          mode === "picker"
            ? "Interactive location picker map"
            : "Rescue demand and deployment GIS map"
        }
      >
        {/* Topographic fallback graticule (visible when offline or tiles off) */}
        <div className="gis-graticule" aria-hidden="true" />

        {/* OSM/Carto Slippy Tiles */}
        <div className="gis-tile-layer" aria-hidden="true">
          {tiles.map((tile) =>
            failedTiles[tile.key] ? null : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={tile.key}
                src={tile.url}
                alt=""
                draggable={false}
                loading="lazy"
                onError={() =>
                  setFailedTiles((prev) => ({ ...prev, [tile.key]: true }))
                }
                style={{
                  left: Math.round(tile.left),
                  top: Math.round(tile.top),
                  width: TILE_SIZE,
                  height: TILE_SIZE,
                }}
              />
            ),
          )}
        </div>

        {/* Vector Overlay: River corridors, Cluster radii & Deployment vectors */}
        <svg
          className="gis-vector-layer"
          width={viewport.width}
          height={viewport.height}
          aria-hidden="true"
        >
          {showLayers.rivers &&
            RIVER_GAUGE_STATIONS.map((station) => {
              const status = riverGaugeStatus(station).toLowerCase();
              const pointsAttr = station.path
                .map(([lat, lng]) => {
                  const pt = project(lat, lng);
                  return `${pt.x},${pt.y}`;
                })
                .join(" ");
              return (
                <polyline
                  key={`river-line-${station.id}`}
                  points={pointsAttr}
                  className={`gis-river-line status-${status}`}
                />
              );
            })}

          {showLayers.clusters &&
            filteredClusters.map((cluster) => {
              const pt = project(cluster.centroidLat, cluster.centroidLng);
              const radiusPx = Math.max(
                22,
                Math.min(180, (cluster.spreadKm * 1000) / mpp),
              );
              const tier = priorityTier(cluster.priorityScore);
              const selected = selectedClusterId === cluster.id;
              return (
                <g key={cluster.id}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={radiusPx}
                    className={`gis-cluster-ring tier-${tier} ${
                      selected ? "is-selected" : ""
                    }`}
                  />
                </g>
              );
            })}

          {highlightedVectors.map((vec, index) => {
            const from = project(vec.fromLat, vec.fromLng);
            const to = project(vec.toLat, vec.toLng);
            const midX = (from.x + to.x) / 2;
            const midY = (from.y + to.y) / 2;
            return (
              <g key={`${vec.kind}-${index}`}>
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  className={`gis-route-line kind-${vec.kind}`}
                />
                <rect
                  x={midX - 34}
                  y={midY - 10}
                  width={68}
                  height={20}
                  rx={4}
                  className="gis-route-pill"
                />
                <text
                  x={midX}
                  y={midY + 4}
                  textAnchor="middle"
                  className="gis-route-text"
                >
                  {vec.label}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Marker Layer */}
        <div className="gis-marker-layer">
          {showLayers.depots &&
            depots.map((depot) => {
              const pt = project(depot.latitude, depot.longitude);
              return (
                <div
                  key={depot.id}
                  className="gis-marker gis-marker-depot"
                  style={{ left: pt.x, top: pt.y }}
                  title={`${depot.name} (${depot.code})`}
                >
                  <Warehouse size={14} aria-hidden="true" />
                  <span>{depot.code}</span>
                </div>
              );
            })}

          {showLayers.teams &&
            teams.map((team) => {
              const pt = project(team.latitude, team.longitude);
              return (
                <div
                  key={team.id}
                  className={`gis-marker gis-marker-team status-${team.operationalStatus.toLowerCase()}`}
                  style={{ left: pt.x, top: pt.y }}
                  title={`${team.name} · ${team.organizationType} (${team.operationalStatus})`}
                >
                  <Shield size={13} aria-hidden="true" />
                  <span>{team.code}</span>
                </div>
              );
            })}

          {showLayers.rivers &&
            RIVER_GAUGE_STATIONS.map((station) => {
              const pt = project(
                station.stationCoords.lat,
                station.stationCoords.lng,
              );
              const status = riverGaugeStatus(station);
              const isSelected = selectedRiver?.id === station.id;
              return (
                <button
                  key={station.id}
                  type="button"
                  data-map-control="true"
                  onClick={() =>
                    setSelectedRiver((prev) =>
                      prev?.id === station.id ? null : station,
                    )
                  }
                  className={`gis-river-pin status-${status.toLowerCase()} ${
                    isSelected ? "is-selected" : ""
                  }`}
                  style={{ left: pt.x, top: pt.y }}
                  title={`${station.riverName} (${station.stationName}): ${station.currentLevelM.toFixed(2)}m · ${status}`}
                >
                  <Waves size={12} aria-hidden="true" />
                  <span>{station.currentLevelM.toFixed(1)}m</span>
                </button>
              );
            })}

          {showLayers.requests &&
            filteredRequests.map((req) => {
              const pt = project(req.latitude, req.longitude);
              const selected = selectedRequestId === req.id;
              return (
                <button
                  key={req.id}
                  type="button"
                  data-map-control="true"
                  onClick={() => onSelectRequest?.(req.id)}
                  className={`gis-sos-pin urgency-${req.urgency.toLowerCase()} ${
                    selected ? "is-selected" : ""
                  }`}
                  style={{ left: pt.x, top: pt.y }}
                  title={`${req.trackingCode} · ${req.peopleCount} people · ${req.urgency}`}
                  aria-label={`Rescue request ${req.trackingCode}, ${req.peopleCount} people, ${req.urgency}`}
                >
                  <span className="gis-sos-dot" />
                </button>
              );
            })}

          {showLayers.clusters &&
            filteredClusters.map((cluster) => {
              const pt = project(cluster.centroidLat, cluster.centroidLng);
              const tier = priorityTier(cluster.priorityScore);
              const selected = selectedClusterId === cluster.id;
              return (
                <button
                  key={cluster.id}
                  type="button"
                  data-map-control="true"
                  onClick={() => {
                    onSelectCluster?.(cluster.id);
                    setViewCenter({
                      latitude: cluster.centroidLat,
                      longitude: cluster.centroidLng,
                    });
                  }}
                  className={`gis-cluster-badge tier-${tier} ${
                    selected ? "is-selected" : ""
                  }`}
                  style={{ left: pt.x, top: pt.y }}
                  title={`${cluster.clusterCode}: ${cluster.requestCount} requests, ${cluster.totalPeople} people (Priority ${cluster.priorityScore}/100)`}
                >
                  <Users size={12} aria-hidden="true" />
                  <strong>{cluster.totalPeople}</strong>
                  <small>{cluster.requestCount} SOS</small>
                </button>
              );
            })}

          {pickedPoint && (
            <div
              className="gis-picked-pin"
              style={{
                left: project(pickedPoint.latitude, pickedPoint.longitude).x,
                top: project(pickedPoint.latitude, pickedPoint.longitude).y,
              }}
              aria-label="Selected emergency location"
            >
              <MapPin size={26} aria-hidden="true" />
              <span>Incident pin</span>
            </div>
          )}
        </div>

        {/* Map Controls */}
        <div className="gis-controls" data-map-control="true">
          <button
            type="button"
            className="gis-ctrl-btn"
            onClick={() => setZoom((z) => Math.min(17, z + 1))}
            aria-label="Zoom in"
            title="Zoom in"
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            className="gis-ctrl-btn"
            onClick={() => setZoom((z) => Math.max(5, z - 1))}
            aria-label="Zoom out"
            title="Zoom out"
          >
            <Minus size={16} />
          </button>
          <button
            type="button"
            className="gis-ctrl-btn"
            onClick={fitAllFeatures}
            aria-label="Center map on incidents"
            title="Center map"
          >
            <Crosshair size={15} />
          </button>
        </div>

        {/* Layer Toggles (operator / public) */}
        {mode !== "picker" && (
          <div className="gis-layer-bar" data-map-control="true">
            <span className="gis-layer-title">
              <Layers size={13} aria-hidden="true" /> Layers
            </span>
            <label>
              <input
                type="checkbox"
                checked={showLayers.clusters}
                onChange={(e) =>
                  setShowLayers((s) => ({ ...s, clusters: e.target.checked }))
                }
              />
              Clusters
            </label>
            <label>
              <input
                type="checkbox"
                checked={showLayers.requests}
                onChange={(e) =>
                  setShowLayers((s) => ({ ...s, requests: e.target.checked }))
                }
              />
              SOS pins
            </label>
            <label>
              <input
                type="checkbox"
                checked={showLayers.rivers}
                onChange={(e) =>
                  setShowLayers((s) => ({ ...s, rivers: e.target.checked }))
                }
              />
              Rivers
            </label>
            {mode === "operator" && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={showLayers.teams}
                    onChange={(e) =>
                      setShowLayers((s) => ({ ...s, teams: e.target.checked }))
                    }
                  />
                  Teams
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={showLayers.depots}
                    onChange={(e) =>
                      setShowLayers((s) => ({ ...s, depots: e.target.checked }))
                    }
                  />
                  Depots
                </label>
              </>
            )}
          </div>
        )}

        {/* Severity Filter Pills (operator / public) */}
        {mode !== "picker" && (
          <div
            className="gis-severity-bar"
            data-map-control="true"
            role="group"
            aria-label="Filter map by priority severity"
          >
            {(
              [
                { key: "ALL", label: "All zones" },
                { key: "CRITICAL", label: "Critical 75+" },
                { key: "HIGH", label: "High 50+" },
                { key: "MODERATE", label: "Moderate 25+" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`gis-sev-btn sev-${opt.key.toLowerCase()} ${
                  severityFilter === opt.key ? "is-active" : ""
                }`}
                onClick={() => setSeverityFilter(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {selectedRiver && mode !== "picker" && (
          <div className="gis-river-card" data-map-control="true">
            <div className="gis-river-card-head">
              <div>
                <strong>{selectedRiver.riverName}</strong>
                <small>{selectedRiver.stationName}</small>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRiver(null)}
                aria-label="Close river gauge details"
              >
                <X size={14} />
              </button>
            </div>
            <div className="gis-river-metrics">
              <span>
                Level: <strong>{selectedRiver.currentLevelM.toFixed(2)}m</strong>
              </span>
              <span>
                Danger: <strong>{selectedRiver.dangerLevelM.toFixed(2)}m</strong>
              </span>
              <span>
                Trend: <strong>{selectedRiver.trend}</strong>
              </span>
            </div>
          </div>
        )}

        {/* Picker guidance banner */}
        {mode === "picker" && (
          <div className="gis-picker-hint" data-map-control="true">
            <LocateFixed size={14} aria-hidden="true" />
            Click anywhere on the map to pin exact emergency coordinates, or drag to pan.
          </div>
        )}

        {/* Scale & Coordinates bar */}
        <div className="gis-status-bar">
          <div className="gis-scale">
            <span style={{ width: scalePx }} />
            <small>{scaleLabel}</small>
          </div>
          <div className="gis-coords">
            {(cursorCoords ?? { lat: viewCenter.latitude, lng: viewCenter.longitude }).lat.toFixed(4)}
            ° N,{" "}
            {(cursorCoords ?? { lat: viewCenter.latitude, lng: viewCenter.longitude }).lng.toFixed(4)}
            ° E · Z{zoom}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="gis-legend">
        <span>
          <i className="dot tier-critical" /> Critical cluster (75–100)
        </span>
        <span>
          <i className="dot tier-high" /> High priority (50–74)
        </span>
        <span>
          <i className="dot tier-medium" /> Moderate (25–49)
        </span>
        <span>
          <i className="dot sos-dot" /> Citizen SOS pin
        </span>
        {mode !== "picker" && (
          <span>
            <i className="dot river-dot" /> River flood gauge
          </span>
        )}
        {mode === "operator" && (
          <>
            <span>
              <i className="dot team-dot" /> Rescue team base
            </span>
            <span>
              <i className="dot depot-dot" /> Supply depot
            </span>
          </>
        )}
        <span className="gis-attribution">
          GIS Grid ·{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            © OpenStreetMap contributors
          </a>
        </span>
      </div>
    </div>
  );
}
