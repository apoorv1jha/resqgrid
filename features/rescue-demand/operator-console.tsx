"use client";

import { nextRescueStatuses } from "@/lib/rescue/status";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import type { Role } from "@prisma/client";
import {
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Package,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Users,
  Warehouse,
} from "lucide-react";
import {
  RescueGisMap,
  type MapClusterNode,
  type MapDepotPin,
  type MapRequestPin,
  type MapTeamPin,
} from "@/components/map/rescue-gis-map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ScoreBreakdown = {
  threatToLife: number;
  vulnerability: number;
  accessBarrier: number;
  headcountScale: number;
  waitingTime: number;
  total: number;
};

type RecommendedResources = {
  rescueBoats: number;
  lifeJackets: number;
  medicalKits: number;
  foodWaterPacks: number;
};

type CitizenRequestRow = MapRequestPin & {
  reporterName: string;
  reporterPhone: string;
  addressLandmark: string;
  waterLevel: string;
  vulnerableCount: number;
  medicalNeeds: string;
  description: string;
  needsBoat: boolean;
  needsMedical: boolean;
  needsFoodWater: boolean;
  clusterId: string | null;
  assignedOperationId: string | null;
  statusNotes: string;
  createdAt: string;
};

type ClusterRow = MapClusterNode & {
  radiusKm: number;
  areaId: string | null;
  operationId: string | null;
  notes: string;
  scoreBreakdown: ScoreBreakdown;
  recommendedResources: RecommendedResources;
  area: { id: string; name: string; district: string; state: string } | null;
  operation: {
    id: string;
    operationCode: string;
    title: string;
    status: string;
    priority: string;
  } | null;
  requests: CitizenRequestRow[];
};

type AreaRow = {
  id: string;
  name: string;
  district: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
};

type TeamRow = {
  id: string;
  name: string;
  code: string;
  organizationType: string;
  baseLocation: string | null;
  latitude: number | null;
  longitude: number | null;
  operationalStatus: string;
  contactPerson?: string | null;
  contactPhone?: string | null;
};

type DepotRow = {
  locationId: string;
  locationName: string;
  locationCode: string;
  district: string;
  latitude: number | null;
  longitude: number | null;
  items: Array<{
    resourceId: string;
    resourceName: string;
    sku: string;
    unit: string;
    availableQty: number;
  }>;
};

type ResourceOption = {
  id: string;
  name: string;
  sku: string;
  unit: string;
};

export type OperatorDemandPayload = {
  clusters: ClusterRow[];
  requests: CitizenRequestRow[];
  attention: Record<"critical" | "oldest" | "stale", {
    id: string; trackingCode: string; district: string; addressLandmark: string;
    status: string; clusterId: string | null; assignedOperationId: string | null;
    createdAt: string; updatedAt: string;
  }[]>;
  areas: AreaRow[];
  teams: TeamRow[];
  locations: Array<{
    id: string;
    name: string;
    code: string;
    district: string;
    latitude: number | null;
    longitude: number | null;
  }>;
  depots: DepotRow[];
  resources: ResourceOption[];
};

function haversineClientKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function suggestedPriority(score: number): "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" {
  if (score >= 75) return "CRITICAL";
  if (score >= 50) return "HIGH";
  if (score >= 25) return "MEDIUM";
  return "LOW";
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function OperatorRescueConsole({
  initialData,
  role,
}: {
  initialData: OperatorDemandPayload;
  role: Role;
}) {
  const [data, setData] = useState<OperatorDemandPayload>(initialData);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(
    initialData.clusters[0]?.id ?? null,
  );
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [queue, setQueue] = useState<keyof OperatorDemandPayload["attention"]>("critical");
  const [districtFilter, setDistrictFilter] = useState("");
  const [includeResolved, setIncludeResolved] = useState(false);
  const [radiusKm, setRadiusKm] = useState(1.5);
  const [clusteringBusy, setClusteringBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null,
  );

  // Deployment planner state
  const selectedCluster = useMemo(
    () =>
      data.clusters.find((c) => c.id === selectedClusterId) ??
      data.clusters[0] ??
      null,
    [data.clusters, selectedClusterId],
  );

  const firstCluster = initialData.clusters[0] ?? null;
  const [planTitle, setPlanTitle] = useState(
    firstCluster
      ? `Response: ${firstCluster.district} (${firstCluster.clusterCode})`
      : "",
  );
  const [planAreaId, setPlanAreaId] = useState(
    firstCluster?.areaId ||
      (firstCluster
        ? initialData.areas.find(
            (a) =>
              a.district.toLowerCase() === firstCluster.district.toLowerCase(),
          )?.id
        : undefined) ||
      initialData.areas[0]?.id ||
      "",
  );
  const [planPriority, setPlanPriority] = useState<
    "CRITICAL" | "HIGH" | "MEDIUM" | "LOW"
  >(firstCluster ? suggestedPriority(firstCluster.priorityScore) : "HIGH");
  const [overrideReason, setOverrideReason] = useState("");
  const [planTeamId, setPlanTeamId] = useState("");
  const [planNotes, setPlanNotes] = useState(
    firstCluster
      ? `Mobilizing rescue response for ${firstCluster.totalPeople} citizens (${firstCluster.vulnerableCount} vulnerable) across ${firstCluster.requestCount} SOS requests.`
      : "",
  );
  const [planResourceId, setPlanResourceId] = useState(
    initialData.resources[0]?.id ?? "",
  );
  const [planResourceQty, setPlanResourceQty] = useState("2");
  const [planItems, setPlanItems] = useState<
    Array<{ resourceId: string; quantity: string; label: string }>
  >([]);
  const [planningBusy, setPlanningBusy] = useState(false);

  // Request status quick update state
  const [statusDraft, setStatusDraft] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [updatingReqId, setUpdatingReqId] = useState<string | null>(null);

  const syncFormToCluster = (cluster: ClusterRow | null) => {
    if (!cluster) return;
    setSelectedClusterId(cluster.id);
    setPlanTitle(`Response: ${cluster.district} (${cluster.clusterCode})`);
    const matchingArea =
      cluster.areaId ||
      data.areas.find(
        (a) => a.district.toLowerCase() === cluster.district.toLowerCase(),
      )?.id ||
      data.areas[0]?.id ||
      "";
    setPlanAreaId(matchingArea);
    setPlanPriority(suggestedPriority(cluster.priorityScore));
    setOverrideReason("");
    setPlanNotes(
      `Mobilizing rescue response for ${cluster.totalPeople} citizens (${cluster.vulnerableCount} vulnerable) across ${cluster.requestCount} SOS requests.`,
    );
  };

  async function reloadData(nextResolved = includeResolved, nextDistrict = districtFilter) {
    const query = new URLSearchParams();
    if (nextDistrict) query.set("district", nextDistrict);
    if (nextResolved) query.set("includeResolved", "true");
    const res = await fetch(`/api/rescue-demand?${query}`, { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    const nextPayload = json.data as OperatorDemandPayload;
    setData(nextPayload);
    if (
      nextPayload.clusters.length > 0 &&
      !nextPayload.clusters.some((c) => c.id === selectedClusterId)
    ) {
      syncFormToCluster(nextPayload.clusters[0]);
    }
  }

  async function runRecluster() {
    setClusteringBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/rescue-demand/cluster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ radiusKm }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({
          kind: "err",
          text: json?.error?.message ?? "Could not re-run clustering.",
        });
        return;
      }
      await reloadData();
      setBanner({
        kind: "ok",
        text: `Spatial clustering completed at ${radiusKm} km radius (${json.data.clusterCount} open cluster${json.data.clusterCount === 1 ? "" : "s"}).`,
      });
    } catch {
      setBanner({ kind: "err", text: "Failed to re-cluster rescue demand." });
    } finally {
      setClusteringBusy(false);
    }
  }

  async function handleCreatePlan(event: FormEvent) {
    event.preventDefault();
    if (!selectedCluster) return;
    setPlanningBusy(true);
    setBanner(null);
    try {
      const effectiveTitle =
        planTitle.trim() ||
        `Response: ${selectedCluster.district} (${selectedCluster.clusterCode})`;
      const effectiveAreaId =
        planAreaId || selectedCluster.areaId || data.areas[0]?.id;
      const effectivePriority = planPriority;
      const res = await fetch(
        `/api/rescue-demand/clusters/${selectedCluster.id}/plan`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: effectiveTitle,
            description:
              planNotes.trim() ||
              `Rescue deployment for cluster ${selectedCluster.clusterCode} (${selectedCluster.totalPeople} citizens).`,
            areaId: effectiveAreaId,
            priority: effectivePriority,
            overrideReason: overrideReason.trim() || undefined,
            rescueTeamId: planTeamId || undefined,
            statusNote:
              planTeamId
                ? "Rescue operation created and response team assigned."
                : "Rescue operation planned; awaiting stock reservation.",
            requests: planItems.map((i) => ({
              resourceId: i.resourceId,
              quantity: i.quantity,
              notes: `Cluster ${selectedCluster.clusterCode}`,
            })),
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setBanner({
          kind: "err",
          text: json?.error?.message ?? "Could not create deployment plan.",
        });
        return;
      }
      setPlanItems([]);
      setBanner({
        kind: "ok",
        text: `Operation ${json.data.operation.operationCode} created for ${selectedCluster.clusterCode}. You can now reserve depot stock.`,
      });
      await reloadData();
    } catch {
      setBanner({ kind: "err", text: "Error submitting deployment plan." });
    } finally {
      setPlanningBusy(false);
    }
  }

  async function handleUpdateRequestStatus(requestId: string, expectedStatus: string) {
    const nextStatus = statusDraft[requestId];
    const nextNote = noteDraft[requestId]?.trim();
    if (!nextStatus || !nextNote || nextNote.length < 4) {
      setBanner({
        kind: "err",
        text: "Select a status and enter at least 4 characters for the operational note.",
      });
      return;
    }
    setUpdatingReqId(requestId);
    setBanner(null);
    try {
      const res = await fetch(`/api/rescue-requests/${requestId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, note: nextNote, expectedStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({
          kind: "err",
          text: json?.error?.message ?? "Failed to update request status.",
        });
        if (res.status === 409) {
          await reloadData();
          setStatusDraft((prev) => ({ ...prev, [requestId]: "" }));
        }
        return;
      }
      await reloadData();
      setBanner({
        kind: "ok",
        text: `Updated ${json.data.trackingCode} to ${formatLabel(nextStatus)}.`,
      });
    } catch {
      setBanner({ kind: "err", text: "Network error updating request status." });
    } finally {
      setUpdatingReqId(null);
    }
  }

  const districts = useMemo(
    () =>
      Array.from(new Set(data.clusters.map((c) => c.district))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [data.clusters],
  );

  const rankedTeams = useMemo(() => {
    return data.teams
      .map((team) => ({
        ...team,
        distanceKm:
          selectedCluster &&
          team.latitude != null &&
          team.longitude != null
            ? Number(
                haversineClientKm(
                  selectedCluster.centroidLat,
                  selectedCluster.centroidLng,
                  team.latitude,
                  team.longitude,
                ).toFixed(2),
              )
            : null,
      }))
      .sort((a, b) => {
        if (a.operationalStatus === "AVAILABLE" && b.operationalStatus !== "AVAILABLE")
          return -1;
        if (b.operationalStatus === "AVAILABLE" && a.operationalStatus !== "AVAILABLE")
          return 1;
        return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
      });
  }, [data.teams, selectedCluster]);

  const rankedDepots = useMemo(() => {
    return data.depots
      .map((depot) => ({
        ...depot,
        distanceKm:
          selectedCluster &&
          depot.latitude != null &&
          depot.longitude != null
            ? Number(
                haversineClientKm(
                  selectedCluster.centroidLat,
                  selectedCluster.centroidLng,
                  depot.latitude,
                  depot.longitude,
                ).toFixed(2),
              )
            : null,
      }))
      .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  }, [data.depots, selectedCluster]);

  const mapDepots: MapDepotPin[] = data.locations
    .filter((l) => l.latitude != null && l.longitude != null)
    .map((l) => ({
      id: l.id,
      name: l.name,
      code: l.code,
      district: l.district,
      latitude: l.latitude!,
      longitude: l.longitude!,
    }));

  const mapTeams: MapTeamPin[] = data.teams
    .filter((t) => t.latitude != null && t.longitude != null)
    .map((t) => ({
      id: t.id,
      name: t.name,
      code: t.code,
      organizationType: t.organizationType,
      operationalStatus: t.operationalStatus,
      latitude: t.latitude!,
      longitude: t.longitude!,
    }));

  const highlightedVectors = useMemo(() => {
    if (!selectedCluster) return [];
    const vectors: Array<{
      fromLat: number;
      fromLng: number;
      toLat: number;
      toLng: number;
      label: string;
      kind: "team" | "depot";
    }> = [];
    const topTeam = rankedTeams.find(
      (t) =>
        t.operationalStatus === "AVAILABLE" &&
        t.latitude != null &&
        t.longitude != null,
    );
    if (topTeam && topTeam.distanceKm != null) {
      vectors.push({
        fromLat: topTeam.latitude!,
        fromLng: topTeam.longitude!,
        toLat: selectedCluster.centroidLat,
        toLng: selectedCluster.centroidLng,
        label: `${topTeam.code} · ${topTeam.distanceKm} km`,
        kind: "team",
      });
    }
    const topDepot = rankedDepots.find(
      (d) => d.latitude != null && d.longitude != null,
    );
    if (topDepot && topDepot.distanceKm != null) {
      vectors.push({
        fromLat: topDepot.latitude!,
        fromLng: topDepot.longitude!,
        toLat: selectedCluster.centroidLat,
        toLng: selectedCluster.centroidLng,
        label: `${topDepot.locationCode} · ${topDepot.distanceKm} km`,
        kind: "depot",
      });
    }
    return vectors;
  }, [rankedDepots, rankedTeams, selectedCluster]);

  const totalPeople = data.requests.reduce((s, r) => s + r.peopleCount, 0);
  const availableTeamsCount = data.teams.filter(
    (t) => t.operationalStatus === "AVAILABLE",
  ).length;
  const activePrioritySuggestion = selectedCluster
    ? suggestedPriority(selectedCluster.priorityScore)
    : "HIGH";
  const priorityOverridden =
    selectedCluster && planPriority !== activePrioritySuggestion;

  const mapCenter = selectedCluster
    ? {
        latitude: selectedCluster.centroidLat,
        longitude: selectedCluster.centroidLng,
      }
    : { latitude: 25.609, longitude: 85.137 };

  return (
    <div className="demand-console">
      {role === "AUTHORITY" && (
        <section className="panel attention-queue">
          <h2>Needs attention</h2>
          <header>
          <label>Show requests{" "}
            <select value={queue} onChange={event => setQueue(event.target.value as typeof queue)}>
              <option value="critical">Critical without an active team</option>
              <option value="oldest">Oldest without an active team</option>
              <option value="stale">Assigned without an update for 30 minutes</option>
            </select>
          </label>
          <Button variant="outline" onClick={() => void reloadData().catch(() => setBanner({ kind: "err", text: "Could not refresh the queue." }))}>Refresh queue</Button>
          </header>
          {data.attention[queue].length === 0 && <p>No matching requests.</p>}
          {data.attention[queue].map(request => (
            <details key={request.id}>
              <summary>{request.trackingCode} · {request.district} · {formatLabel(request.status)}</summary>
              <p>{request.addressLandmark}</p>
              <p>Received {new Date(request.createdAt).toUTCString()} · Updated {new Date(request.updatedAt).toUTCString()}</p>
              {request.assignedOperationId ? (
                <Link href={`/authority/operations/${request.assignedOperationId}`}>Open operation</Link>
              ) : request.clusterId ? (
                <a href="#deployment-planner" onClick={() => {
                  syncFormToCluster(data.clusters.find(c => c.id === request.clusterId) ?? null);
                  setSelectedRequestId(request.id);
                }}>Open deployment planner</a>
              ) : <p>Awaiting grouping</p>}
            </details>
          ))}
        </section>
      )}
      {/* KPI Strip */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-top">
            <span>Active SOS requests</span>
            <span className="stat-icon">
              <Compass size={18} />
            </span>
          </div>
          <strong className="stat-value">{data.requests.length}</strong>
          <p>Citizen requests requiring triage or response</p>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Stranded citizens</span>
            <span className="stat-icon">
              <Users size={18} />
            </span>
          </div>
          <strong className="stat-value">{totalPeople}</strong>
          <p>
            Across {data.clusters.length} spatial demand{" "}
            {data.clusters.length === 1 ? "cluster" : "clusters"}
          </p>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Available teams</span>
            <span className="stat-icon">
              <Shield size={18} />
            </span>
          </div>
          <strong className="stat-value">{availableTeamsCount}</strong>
          <p>Ready for deployment assignment</p>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Supply depots with stock</span>
            <span className="stat-icon">
              <Warehouse size={18} />
            </span>
          </div>
          <strong className="stat-value">{data.depots.length}</strong>
          <p>Active inventory locations with usable stock</p>
        </div>
      </div>

      {banner && (
        <div
          role={banner.kind === "err" ? "alert" : "status"}
          className={
            banner.kind === "err" ? "error-banner" : "inventory-confirmed"
          }
          style={{ marginBottom: 16 }}
        >
          {banner.text}
        </div>
      )}

      {/* Clustering & Filter Controls */}
      <section className="panel demand-toolbar">
        <div className="demand-toolbar-group">
          <span className="demand-toolbar-label">
            <SlidersHorizontal size={15} aria-hidden="true" /> Spatial Clustering
          </span>
          {role === "AUTHORITY" && (
            <>
              <label htmlFor="cluster-radius-select">Radius</label>
              <select
                id="cluster-radius-select"
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                style={{ width: 120 }}
              >
                <option value={0.5}>0.5 km</option>
                <option value={1}>1.0 km</option>
                <option value={1.5}>1.5 km</option>
                <option value={2.5}>2.5 km</option>
                <option value={5}>5.0 km</option>
              </select>
              <Button
                type="button"
                variant="outline"
                disabled={clusteringBusy}
                onClick={runRecluster}
              >
                <RefreshCw
                  size={15}
                  className={clusteringBusy ? "spin" : ""}
                  aria-hidden="true"
                />
                {clusteringBusy ? "Clustering…" : "Re-cluster open SOS"}
              </Button>
            </>
          )}
        </div>
        <div className="demand-toolbar-group">
          <label htmlFor="demand-district-filter">District</label>
          <select
            id="demand-district-filter"
            value={districtFilter}
            onChange={(e) => {
              setDistrictFilter(e.target.value);
              void reloadData(includeResolved, e.target.value);
            }}
            style={{ width: 160 }}
          >
            <option value="">All districts</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={includeResolved}
              onChange={(e) => {
                setIncludeResolved(e.target.checked);
                void reloadData(e.target.checked, districtFilter);
              }}
            />
            Show resolved
          </label>
        </div>
      </section>

      {/* Interactive Command GIS Map */}
      <section className="panel" style={{ padding: 16 }}>
        <div className="demand-map-header">
          <div>
            <h2>Geospatial Rescue Demand &amp; Resource Proximity Map</h2>
            <p>
              Select any cluster circle or badge to view demand breakdown, nearest
              available rescue teams, and depot supply routes.
            </p>
          </div>
          {selectedCluster && (
            <span className="count-badge">
              Active focus: {selectedCluster.clusterCode} ({selectedCluster.centroidLat.toFixed(4)}
              °, {selectedCluster.centroidLng.toFixed(4)}°)
            </span>
          )}
        </div>
        <RescueGisMap
          mode="operator"
          height={440}
          center={mapCenter}
          initialZoom={12}
          clusters={data.clusters}
          requests={data.requests}
          depots={mapDepots}
          teams={mapTeams}
          selectedClusterId={selectedCluster?.id ?? null}
          onSelectCluster={(id) => {
            const found = data.clusters.find((c) => c.id === id) ?? null;
            syncFormToCluster(found);
          }}
          selectedRequestId={selectedRequestId}
          onSelectRequest={setSelectedRequestId}
          highlightedVectors={highlightedVectors}
        />
      </section>

      {/* Priority Cluster Queue + Deployment Assistant */}
      <div className="demand-split">
        {/* Left: Ranked Cluster Queue */}
        <section className="panel demand-queue">
          <div className="panel-heading">
            <div>
              <h2>Prioritized Cluster Queue</h2>
              <p>Ranked by weighted life-threat, vulnerability, access &amp; wait time</p>
            </div>
            <span className="count-badge">{data.clusters.length}</span>
          </div>
          {data.clusters.length === 0 ? (
            <div className="inventory-content">
              <p className="muted">No active rescue clusters in this scope.</p>
            </div>
          ) : (
            <ul className="demand-queue-list">
              {data.clusters.map((cluster) => {
                const isSelected = selectedCluster?.id === cluster.id;
                const tier =
                  cluster.priorityScore >= 75
                    ? "critical"
                    : cluster.priorityScore >= 50
                      ? "high"
                      : "medium";
                return (
                  <li key={cluster.id}>
                    <button
                      type="button"
                      className={`demand-queue-item ${isSelected ? "is-selected" : ""}`}
                      onClick={() => syncFormToCluster(cluster)}
                    >
                      <div className="demand-queue-top">
                        <strong>{cluster.clusterCode}</strong>
                        <span className={`civic-score-pill tier-${tier}`}>
                          Priority {cluster.priorityScore}/100
                        </span>
                      </div>
                      <p className="demand-queue-title">{cluster.title}</p>
                      <div className="demand-queue-metrics">
                        <span>{cluster.totalPeople} people</span>
                        <span>{cluster.vulnerableCount} vulnerable</span>
                        <span>{cluster.requestCount} SOS</span>
                        <span>{formatLabel(cluster.status)}</span>
                      </div>
                      {cluster.operation && (
                        <div className="demand-queue-op">
                          Operation: {cluster.operation.operationCode}
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Deployment Planning Assistant */}
        <section className="panel demand-planner">
          {!selectedCluster ? (
            <div className="inventory-content">
              <h2>Select a Demand Cluster</h2>
              <p className="muted">
                Choose a cluster from the queue or map to inspect its priority score
                breakdown and plan rescue deployment.
              </p>
            </div>
          ) : (
            <div className="inventory-content">
              <div className="demand-planner-head">
                <div>
                  <span className="civic-kicker">DEPLOYMENT ASSISTANT</span>
                  <h2>{selectedCluster.clusterCode} — {selectedCluster.district}</h2>
                  <p className="muted">{selectedCluster.title}</p>
                </div>
                <span id="deployment-planner" className="civic-badge status-active">
                  {formatLabel(selectedCluster.status)}
                </span>
              </div>

              {/* Priority Factor Breakdown */}
              <div className="demand-breakdown-box">
                <h3>Priority Score Breakdown ({selectedCluster.priorityScore} / 100)</h3>
                <div className="demand-factor-grid">
                  <div>
                    <span>Threat to life</span>
                    <strong>{selectedCluster.scoreBreakdown.threatToLife} / 35</strong>
                  </div>
                  <div>
                    <span>Vulnerable people</span>
                    <strong>{selectedCluster.scoreBreakdown.vulnerability} / 20</strong>
                  </div>
                  <div>
                    <span>Blocked access</span>
                    <strong>{selectedCluster.scoreBreakdown.accessBarrier} / 15</strong>
                  </div>
                  <div>
                    <span>Headcount scale</span>
                    <strong>{selectedCluster.scoreBreakdown.headcountScale} / 15</strong>
                  </div>
                  <div>
                    <span>Waiting time</span>
                    <strong>{selectedCluster.scoreBreakdown.waitingTime} / 15</strong>
                  </div>
                </div>
              </div>

              {/* Estimated Resource Requirements */}
              <div className="demand-est-grid">
                <div>
                  <span>Est. Rescue Boats</span>
                  <strong>{selectedCluster.recommendedResources.rescueBoats}</strong>
                </div>
                <div>
                  <span>Est. Life Jackets</span>
                  <strong>{selectedCluster.recommendedResources.lifeJackets}</strong>
                </div>
                <div>
                  <span>Est. Medical Kits</span>
                  <strong>{selectedCluster.recommendedResources.medicalKits}</strong>
                </div>
                <div>
                  <span>Est. Food/Water</span>
                  <strong>{selectedCluster.recommendedResources.foodWaterPacks}</strong>
                </div>
              </div>

              {/* Nearest Teams & Depots */}
              <div className="demand-matching-grid">
                <div>
                  <h3>
                    <Shield size={15} aria-hidden="true" /> Nearest Rescue Teams
                  </h3>
                  {rankedTeams.length === 0 ? (
                    <p className="muted">No active teams registered.</p>
                  ) : (
                    <ul className="demand-match-list">
                      {rankedTeams.slice(0, 4).map((t) => (
                        <li key={t.id}>
                          <div>
                            <strong>
                              {t.name} ({t.code})
                            </strong>
                            <small>
                              {t.organizationType} · {t.operationalStatus}
                            </small>
                          </div>
                          <span>
                            {t.distanceKm != null ? `${t.distanceKm} km` : "No GPS"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h3>
                    <Package size={15} aria-hidden="true" /> Nearest Depot Stock
                  </h3>
                  {rankedDepots.length === 0 ? (
                    <p className="muted">No usable stock in active depots.</p>
                  ) : (
                    <ul className="demand-match-list">
                      {rankedDepots.slice(0, 4).map((d) => (
                        <li key={d.locationId}>
                          <div>
                            <strong>
                              {d.locationName} ({d.locationCode})
                            </strong>
                            <small>
                              {d.items
                                .slice(0, 3)
                                .map((i) => `${i.resourceName}: ${i.availableQty}`)
                                .join(" · ")}
                            </small>
                          </div>
                          <span>
                            {d.distanceKm != null ? `${d.distanceKm} km` : d.district}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Linked Operation OR Deployment Plan Creator */}
              {selectedCluster.operation ? (
                <div className="civic-receipt" style={{ marginTop: 18 }}>
                  <div className="civic-receipt-head">
                    <CheckCircle2 size={20} aria-hidden="true" />
                    <div>
                      <h3>
                        Linked Operation: {selectedCluster.operation.operationCode}
                      </h3>
                      <p>
                        {selectedCluster.operation.title} ·{" "}
                        {selectedCluster.operation.priority} ·{" "}
                        {selectedCluster.operation.status}
                      </p>
                    </div>
                  </div>
                  <div className="civic-receipt-actions">
                    <Button asChild>
                      <Link
                        href={`/${role === "AUTHORITY" ? "authority" : "officer"}/operations/${selectedCluster.operation.id}`}
                      >
                        Open operation <ArrowUpRight size={15} />
                      </Link>
                    </Button>
                    {role === "AUTHORITY" && (
                      <Button asChild variant="outline">
                        <Link
                          href={`/authority/allocations/new?operationId=${selectedCluster.operation.id}`}
                        >
                          Reserve depot stock <ArrowUpRight size={15} />
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                role === "AUTHORITY" && (
                  <form className="demand-plan-form" onSubmit={handleCreatePlan}>
                    <h3>Convert Cluster to Rescue Operation</h3>
                    <p className="muted">
                      Human approval required: review recommended team and resources
                      below before creating the operation.
                    </p>

                    <div className="civic-form-row">
                      <div className="form-field">
                        <label htmlFor="plan-title">Operation Title</label>
                        <Input
                          id="plan-title"
                          required
                          value={
                            planTitle ||
                            `Response: ${selectedCluster.district} (${selectedCluster.clusterCode})`
                          }
                          onChange={(e) => setPlanTitle(e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label htmlFor="plan-area">Operational Area</label>
                        <select
                          id="plan-area"
                          required
                          value={
                            planAreaId ||
                            selectedCluster.areaId ||
                            data.areas[0]?.id ||
                            ""
                          }
                          onChange={(e) => setPlanAreaId(e.target.value)}
                        >
                          {data.areas.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.district})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="civic-form-row">
                      <div className="form-field">
                        <label htmlFor="plan-priority">
                          Priority (Suggested: {activePrioritySuggestion})
                        </label>
                        <select
                          id="plan-priority"
                          value={planPriority}
                          onChange={(e) =>
                            setPlanPriority(
                              e.target.value as "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
                            )
                          }
                        >
                          <option value="CRITICAL">CRITICAL</option>
                          <option value="HIGH">HIGH</option>
                          <option value="MEDIUM">MEDIUM</option>
                          <option value="LOW">LOW</option>
                        </select>
                      </div>
                      <div className="form-field">
                        <label htmlFor="plan-team">Assign Available Team</label>
                        <select
                          id="plan-team"
                          value={planTeamId}
                          onChange={(e) => setPlanTeamId(e.target.value)}
                        >
                          <option value="">Assign later (Planned only)</option>
                          {rankedTeams
                            .filter((t) => t.operationalStatus === "AVAILABLE")
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name} ({t.organizationType}
                                {t.distanceKm != null ? ` · ${t.distanceKm} km` : ""})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {priorityOverridden && (
                      <div className="form-field">
                        <label htmlFor="plan-override">
                          Mandatory Override Reason (Audited) *
                        </label>
                        <Input
                          id="plan-override"
                          required
                          placeholder={`Explain override from ${activePrioritySuggestion} to ${planPriority}`}
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                        />
                      </div>
                    )}

                    {data.resources.length > 0 && (
                      <div className="demand-resource-builder">
                        <label htmlFor="plan-res-select">
                          Attach Resource Requests (Optional)
                        </label>
                        <div className="demand-resource-row">
                          <select
                            id="plan-res-select"
                            value={planResourceId || data.resources[0]?.id || ""}
                            onChange={(e) => setPlanResourceId(e.target.value)}
                          >
                            {data.resources.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} ({r.sku} · {r.unit})
                              </option>
                            ))}
                          </select>
                          <Input
                            type="number"
                            min="1"
                            step="1"
                            value={planResourceQty}
                            onChange={(e) => setPlanResourceQty(e.target.value)}
                            style={{ width: 96 }}
                            aria-label="Resource quantity"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              const targetId =
                                planResourceId || data.resources[0]?.id;
                              const res = data.resources.find(
                                (r) => r.id === targetId,
                              );
                              if (!res || !planResourceQty) return;
                              setPlanItems((prev) => [
                                ...prev.filter((p) => p.resourceId !== res.id),
                                {
                                  resourceId: res.id,
                                  quantity: planResourceQty,
                                  label: `${res.name} × ${planResourceQty} ${res.unit}`,
                                },
                              ]);
                            }}
                          >
                            Add
                          </Button>
                        </div>
                        {planItems.length > 0 && (
                          <ul className="demand-added-items">
                            {planItems.map((item) => (
                              <li key={item.resourceId}>
                                <span>{item.label}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPlanItems((prev) =>
                                      prev.filter(
                                        (p) => p.resourceId !== item.resourceId,
                                      ),
                                    )
                                  }
                                >
                                  Remove
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    <div className="form-field">
                      <label htmlFor="plan-notes">Coordination Note</label>
                      <Input
                        id="plan-notes"
                        value={planNotes}
                        onChange={(e) => setPlanNotes(e.target.value)}
                        placeholder="Operational briefing note for field teams and citizen status"
                      />
                    </div>

                    <Button type="submit" disabled={planningBusy || data.areas.length === 0}>
                      {planningBusy
                        ? "Creating Rescue Operation…"
                        : "Create Rescue Operation & Assign"}
                    </Button>
                  </form>
                )
              )}

              {/* Member Citizen Requests */}
              <div className="demand-members">
                <h3>
                  Citizen SOS Requests in {selectedCluster.clusterCode} (
                  {selectedCluster.requests.length})
                </h3>
                <div className="demand-members-list">
                  {selectedCluster.requests.map((req) => (
                    <article
                      key={req.id}
                      className={`demand-member-card ${
                        selectedRequestId === req.id ? "is-selected" : ""
                      }`}
                    >
                      <div className="demand-member-top">
                        <div>
                          <strong>{req.trackingCode}</strong> · {req.reporterName} (
                          {req.reporterPhone})
                        </div>
                        <div className="civic-track-badges">
                          <span
                            className={`civic-badge urgency-${req.urgency.toLowerCase()}`}
                          >
                            {req.urgency}
                          </span>
                          <span className="civic-badge status-active">
                            {formatLabel(req.status)}
                          </span>
                        </div>
                      </div>
                      <p className="demand-member-loc">
                        {req.addressLandmark}, {req.district} ·{" "}
                        {req.latitude.toFixed(4)}, {req.longitude.toFixed(4)}
                      </p>
                      <p className="demand-member-desc">{req.description}</p>
                      <div className="demand-member-flags">
                        <span>{req.peopleCount} people</span>
                        <span>{req.vulnerableCount} vulnerable</span>
                        <span>Water: {formatLabel(req.waterLevel)}</span>
                        {req.needsBoat && <span>Needs Boat</span>}
                        {req.needsMedical && <span>Needs Medical</span>}
                        {req.medicalNeeds && <span>Med: {req.medicalNeeds}</span>}
                      </div>
                      {(role === "AUTHORITY" || role === "GROUND_OFFICER") && (
                        <div className="demand-status-updater">
                          <select
                            aria-label={`Update status for ${req.trackingCode}`}
                            value={nextRescueStatuses(req.status).includes(statusDraft[req.id]) ? statusDraft[req.id] : ""}
                            onChange={(e) =>
                              setStatusDraft((prev) => ({
                                ...prev,
                                [req.id]: e.target.value,
                              }))
                            }
                          >
                            <option value="">Select next status</option>
                            {nextRescueStatuses(req.status).map(status => (
                              <option key={status} value={status}>{formatLabel(status)}</option>
                            ))}
                          </select>
                          <Input
                            aria-label={`Status note for ${req.trackingCode}`}
                            placeholder="Field progress note..."
                            value={noteDraft[req.id] ?? ""}
                            onChange={(e) =>
                              setNoteDraft((prev) => ({
                                ...prev,
                                [req.id]: e.target.value,
                              }))
                            }
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={updatingReqId === req.id || !nextRescueStatuses(req.status).includes(statusDraft[req.id])}
                            onClick={() => void handleUpdateRequestStatus(req.id, req.status)}
                          >
                            {updatingReqId === req.id ? "Saving…" : "Update"}
                          </Button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
