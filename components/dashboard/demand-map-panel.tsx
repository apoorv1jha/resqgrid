"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, MapPin, TriangleAlert, Users } from "lucide-react";
import {
  RescueGisMap,
  type MapClusterNode,
  type MapDepotPin,
  type MapRequestPin,
  type MapTeamPin,
} from "@/components/map/rescue-gis-map";

type DashboardRole = "ADMIN" | "AUTHORITY" | "GROUND_OFFICER";
type DashboardCluster = MapClusterNode & {
  operation: { operationCode: string; status: string } | null;
};

export function DemandMapPanel({
  role,
  clusters,
  requests,
  depots,
  teams,
}: {
  role: DashboardRole;
  clusters: DashboardCluster[];
  requests: MapRequestPin[];
  depots: MapDepotPin[];
  teams: MapTeamPin[];
}) {
  const [focusedClusterId, setFocusedClusterId] = useState<string | null>(null);
  const selectedClusterId = clusters.some(
    (cluster) => cluster.id === focusedClusterId,
  )
    ? focusedClusterId
    : (clusters[0]?.id ?? null);
  const criticalClusters = clusters.filter(
    (cluster) => cluster.priorityScore >= 75,
  ).length;
  const demandHref =
    role === "ADMIN"
      ? "/admin/rescue-demand"
      : role === "AUTHORITY"
        ? "/authority/rescue-demand"
        : "/officer/rescue-requests";
  const operationsHref =
    role === "AUTHORITY" ? "/authority/operations" : "/officer/operations";
  const mapCenter = clusters[0]
    ? {
        latitude: clusters[0].centroidLat,
        longitude: clusters[0].centroidLng,
      }
    : requests[0]
      ? { latitude: requests[0].latitude, longitude: requests[0].longitude }
      : undefined;

  return (
    <section
      className="dashboard-demand-panel"
      aria-labelledby="dashboard-demand-title"
    >
      <header className="dashboard-demand-heading">
        <div>
          <span className="section-kicker">GEOSPATIAL RESPONSE</span>
          <h2 id="dashboard-demand-title">Rescue demand &amp; operations</h2>
          <p>
            Prioritized SOS clusters, field requests, and response resources in
            one operational view.
          </p>
        </div>
        <div className="dashboard-demand-links">
          <Link href={demandHref} className="dashboard-demand-link">
            Open full demand view <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          {role !== "ADMIN" && (
            <Link href={operationsHref} className="dashboard-demand-secondary">
              Rescue operations
            </Link>
          )}
        </div>
      </header>

      <div className="dashboard-demand-layout">
        <div className="dashboard-demand-map">
          <RescueGisMap
            mode="operator"
            height={380}
            center={mapCenter}
            initialZoom={11}
            clusters={clusters}
            requests={requests}
            depots={depots}
            teams={teams}
            selectedClusterId={selectedClusterId}
            onSelectCluster={setFocusedClusterId}
          />
        </div>

        <aside className="dashboard-demand-queue" aria-label="Demand priority queue">
          <div className="dashboard-demand-queue-heading">
            <div>
              <h3>Priority queue</h3>
              <p>Highest-scoring open clusters</p>
            </div>
            <span className="count-badge">{clusters.length}</span>
          </div>

          <div className="dashboard-demand-summary">
            <div>
              <MapPin size={15} aria-hidden="true" />
              <span>Open clusters</span>
              <strong>{clusters.length.toLocaleString("en-IN")}</strong>
            </div>
            <div>
              <TriangleAlert size={15} aria-hidden="true" />
              <span>Critical (75+)</span>
              <strong>{criticalClusters.toLocaleString("en-IN")}</strong>
            </div>
            <div>
              <Users size={15} aria-hidden="true" />
              <span>SOS pins on map</span>
              <strong>{requests.length.toLocaleString("en-IN")}</strong>
            </div>
          </div>

          {clusters.length === 0 ? (
            <p className="dashboard-demand-empty">
              No active rescue clusters in this authorized view.
            </p>
          ) : (
            <ul className="dashboard-demand-cluster-list">
              {clusters.slice(0, 5).map((cluster) => (
                <li key={cluster.id}>
                  <button
                    type="button"
                    className={`dashboard-demand-cluster ${
                      selectedClusterId === cluster.id ? "is-selected" : ""
                    }`}
                    aria-pressed={selectedClusterId === cluster.id}
                    onClick={() => setFocusedClusterId(cluster.id)}
                  >
                    <span
                      className={`dashboard-demand-priority ${
                        cluster.priorityScore >= 75
                          ? "is-critical"
                          : cluster.priorityScore >= 50
                            ? "is-high"
                            : "is-standard"
                      }`}
                    >
                      {cluster.priorityScore}
                    </span>
                    <span className="dashboard-demand-cluster-copy">
                      <strong>{cluster.clusterCode}</strong>
                      <span>
                        {cluster.district} · {cluster.totalPeople} people ·{" "}
                        {cluster.requestCount} SOS
                      </span>
                      <small>
                        {cluster.operation
                          ? `${cluster.operation.operationCode} · ${cluster.operation.status.replaceAll("_", " ")}`
                          : cluster.status.replaceAll("_", " ")}
                      </small>
                    </span>
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </section>
  );
}
