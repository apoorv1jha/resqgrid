"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  LocateFixed,
  MapPin,
  Search,
  Send,
  ShieldAlert,
  Users,
} from "lucide-react";
import { RescueGisMap, type MapClusterNode } from "@/components/map/rescue-gis-map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type PublicDemandSummary = {
  clusters: MapClusterNode[];
  summary: {
    activeRequests: number;
    peopleAwaitingRescue: number;
    vulnerableAwaitingRescue: number;
    activeClusters: number;
    rescuedCount: number;
  };
};

type SubmitReceipt = {
  id: string;
  trackingCode: string;
  status: string;
  district: string;
  createdAt: string;
  cluster: {
    clusterCode: string;
    priorityScore: number;
    requestCount: number;
  } | null;
};

type TrackResult = {
  trackingCode: string;
  district: string;
  addressLandmark: string;
  category: string;
  urgency: string;
  waterLevel: string;
  peopleCount: number;
  vulnerableCount: number;
  status: string;
  statusNotes: string;
  maskedPhone: string;
  createdAt: string;
  updatedAt: string;
  cluster: {
    clusterCode: string;
    priorityScore: number;
    status: string;
    requestCount: number;
  } | null;
  assignedOperation: {
    operationCode: string;
    title: string;
    status: string;
    priority: string;
    teams: Array<{
      rescueTeam: { name: string; code: string; organizationType: string };
    }>;
  } | null;
  events: Array<{
    id: string;
    status: string;
    note: string;
    createdAt: string;
  }>;
};

const CATEGORIES = [
  { value: "TRAPPED_BY_FLOOD", label: "Trapped by Floodwater" },
  { value: "MEDICAL_EMERGENCY", label: "Medical Emergency" },
  { value: "EVACUATION_NEEDED", label: "Urgent Evacuation Needed" },
  { value: "FOOD_WATER_SHORTAGE", label: "Food & Drinking Water Shortage" },
  { value: "INFRASTRUCTURE_COLLAPSE", label: "Building / Road Collapse" },
  { value: "MISSING_PERSONS", label: "Missing / Stranded Persons" },
] as const;

const URGENCY_LEVELS = [
  { value: "CRITICAL", label: "Critical — Immediate threat to life" },
  { value: "HIGH", label: "High — Stranded / rising water" },
  { value: "MEDIUM", label: "Medium — Supplies / safe shelter needed" },
  { value: "LOW", label: "Low — Non-urgent assistance" },
] as const;

const WATER_LEVELS = [
  { value: "ROOFTOP_ONLY", label: "Stranded on rooftop / upper floor" },
  { value: "WAIST_DEEP", label: "Waist-deep or higher water" },
  { value: "ROAD_BLOCKED", label: "Road access completely cut off" },
  { value: "ACCESSIBLE_BY_BOAT", label: "Accessible by rescue boat only" },
  { value: "UNKNOWN", label: "Unknown / Not applicable" },
] as const;

const STATUS_STEPS = [
  { key: "SUBMITTED", label: "Request Logged" },
  { key: "CLUSTERED", label: "Demand Clustered" },
  { key: "TEAM_ASSIGNED", label: "Team Assigned" },
  { key: "RESCUE_IN_PROGRESS", label: "Rescue Underway" },
  { key: "RESCUED", label: "Rescued / Safe" },
] as const;

const statusStepIndex: Record<string, number> = {
  SUBMITTED: 0,
  CLUSTERED: 1,
  TEAM_ASSIGNED: 2,
  RESCUE_IN_PROGRESS: 3,
  RESCUED: 4,
  CLOSED: 4,
};

const formatIst = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

function formatLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function CitizenRescueHub({
  initialDemand,
}: {
  initialDemand: PublicDemandSummary;
}) {
  const [demand, setDemand] = useState<PublicDemandSummary>(initialDemand);
  const [activeTab, setActiveTab] = useState<"submit" | "track" | "map">("submit");

  useEffect(() => {
    function followLink() {
      if (window.location.hash === "#track-request") setActiveTab("track");
      if (window.location.hash === "#request-help") setActiveTab("submit");
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, []);

  function showTab(tab: "submit" | "track" | "map") {
    setActiveTab(tab);
    const anchor = { submit: "request-help", track: "track-request", map: "rescue-portal" }[tab];
    window.history.replaceState(window.history.state, "", `#${anchor}`);
  }

  // Form state
  const [reporterName, setReporterName] = useState("");
  const [reporterPhone, setReporterPhone] = useState("");
  const [district, setDistrict] = useState("Patna");
  const [addressLandmark, setAddressLandmark] = useState("");
  const [latitude, setLatitude] = useState(25.6122);
  const [longitude, setLongitude] = useState(85.1376);
  const [category, setCategory] = useState("TRAPPED_BY_FLOOD");
  const [urgency, setUrgency] = useState("HIGH");
  const [waterLevel, setWaterLevel] = useState("WAIST_DEEP");
  const [peopleCount, setPeopleCount] = useState(3);
  const [vulnerableCount, setVulnerableCount] = useState(1);
  const [medicalNeeds, setMedicalNeeds] = useState("");
  const [description, setDescription] = useState("");
  const [needsBoat, setNeedsBoat] = useState(true);
  const [needsMedical, setNeedsMedical] = useState(false);
  const [needsFoodWater, setNeedsFoodWater] = useState(true);

  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const pending = useRef<{ body: string; id: string } | null>(null);
  const [receipt, setReceipt] = useState<SubmitReceipt | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Tracking state
  const [trackCode, setTrackCode] = useState("");
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackError, setTrackError] = useState("");
  const [trackResult, setTrackResult] = useState<TrackResult | null>(null);

  const [selectedPublicClusterId, setSelectedPublicClusterId] = useState<string | null>(
    initialDemand.clusters[0]?.id ?? null,
  );

  async function refreshDemand() {
    try {
      const res = await fetch("/api/public/rescue-demand", { cache: "no-store" });
      if (!res.ok) return;
      const { data }: { data: PublicDemandSummary } = await res.json();
      setDemand(data);
    } catch {
      // Keep current snapshot on transient error
    }
  }

  function detectGps() {
    if (!navigator.geolocation) {
      setSubmitError("Browser geolocation is unavailable. Click on the map or enter coordinates.");
      return;
    }
    setLocating(true);
    setSubmitError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setLocating(false);
      },
      () => {
        setSubmitError("Could not read GPS coordinates. Click the map to drop your pin.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    try {
      const payload = {
        reporterName,
        reporterPhone,
        latitude,
        longitude,
        district,
        addressLandmark,
        category,
        urgency,
        waterLevel,
        peopleCount,
        vulnerableCount,
        medicalNeeds,
        description,
        needsBoat,
        needsMedical,
        needsFoodWater,
      };
      const body = JSON.stringify(payload);
      if (!pending.current || pending.current.body !== body) {
        pending.current = { body, id: crypto.randomUUID() };
      }
      const res = await fetch("/api/public/rescue-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, submissionId: pending.current.id }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg =
          json?.error?.details?.formErrors?.[0] ||
          Object.values(json?.error?.details?.fieldErrors ?? {}).flat()[0] ||
          json?.error?.message ||
          "Could not submit rescue request.";
        setSubmitError(String(msg));
        return;
      }
      setReceipt(json.data as SubmitReceipt);
      setTrackCode(json.data.trackingCode);
      await refreshDemand();
    } catch {
      setSubmitError("Network error while submitting request. Try again or call 112.");
    } finally {
      setSubmitting(false);
    }
  }

  async function runTrackLookup(codeToCheck: string) {
    const trimmed = codeToCheck.trim().toUpperCase();
    if (!trimmed) {
      setTrackError("Enter your SOS tracking code.");
      return;
    }
    setTrackingLoading(true);
    setTrackError("");
    setTrackResult(null);
    try {
      const res = await fetch(
        `/api/public/rescue-requests/track?code=${encodeURIComponent(trimmed)}`,
        { cache: "no-store" },
      );
      const json = await res.json();
      if (!res.ok) {
        setTrackError(json?.error?.message ?? "Request not found.");
        return;
      }
      setTrackResult(json.data as TrackResult);
    } catch {
      setTrackError("Unable to reach status service.");
    } finally {
      setTrackingLoading(false);
    }
  }

  const mapCenter = demand.clusters[0]
    ? {
        latitude: demand.clusters[0].centroidLat,
        longitude: demand.clusters[0].centroidLng,
      }
    : { latitude, longitude };

  const selectedCluster =
    demand.clusters.find((c) => c.id === selectedPublicClusterId) ??
    demand.clusters[0] ??
    null;

  return (
    <section
      className="civic-rescue-hub"
      id="rescue-portal"
      aria-labelledby="rescue-portal-title"
    >
      {/* Mode Tabs */}
      <div className="civic-hub-panel">
        <div className="civic-hub-header">
          <div>
            <h2 id="rescue-portal-title">
              Rescue desk
            </h2>
          </div>
          <div className="civic-tabs" role="tablist" aria-label="Citizen portal views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "submit"}
              className={`civic-tab ${activeTab === "submit" ? "is-active" : ""}`}
              id="request-help" onClick={() => showTab("submit")}
            >
              <ShieldAlert size={16} aria-hidden="true" />
              Request help
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "track"}
              className={`civic-tab ${activeTab === "track" ? "is-active" : ""}`}
              aria-label="Track Request Status"
              id="track-request" onClick={() => showTab("track")}
            >
              <Search size={16} aria-hidden="true" />
              Track status
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "map"}
              className={`civic-tab ${activeTab === "map" ? "is-active" : ""}`}
              onClick={() => showTab("map")}
            >
              <MapPin size={16} aria-hidden="true" />
              Rescue map ({demand.clusters.length})
            </button>
          </div>
        </div>

        {/* TAB 1: SUBMIT RESCUE REQUEST */}
        {activeTab === "submit" && (
          <div className="civic-submit-grid">
            <div>
              {receipt ? (
                <div className="civic-receipt" role="status">
                  <div className="civic-receipt-head">
                    <CheckCircle2 size={24} aria-hidden="true" />
                    <div>
                      <h3>Rescue Request Registered</h3>
                      <p>
                        Your request is saved. Keep this code to check for updates.
                      </p>
                    </div>
                  </div>
                  <div className="civic-receipt-code-box">
                    <span>REFERENCE TRACKING CODE</span>
                    <div>
                      <strong>{receipt.trackingCode}</strong>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          void navigator.clipboard?.writeText(receipt.trackingCode);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2000);
                        }}
                      >
                        <ClipboardCopy size={14} />
                        {copiedCode ? "Copied" : "Copy code"}
                      </Button>
                    </div>
                  </div>
                  <dl className="civic-receipt-meta">
                    <div>
                      <dt>District</dt>
                      <dd>{receipt.district}</dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>{receipt.status === "SUBMITTED" ? "Submitted — awaiting grouping" : formatLabel(receipt.status)}</dd>
                    </div>
                    {receipt.cluster && (
                      <>
                        <div>
                          <dt>Demand Cluster</dt>
                          <dd>{receipt.cluster.clusterCode}</dd>
                        </div>
                        <div>
                          <dt>Cluster Priority</dt>
                          <dd>{receipt.cluster.priorityScore} / 100</dd>
                        </div>
                      </>
                    )}
                  </dl>
                  <div className="civic-receipt-actions">
                    <Button
                      type="button"
                      onClick={() => {
                        showTab("track");
                        void runTrackLookup(receipt.trackingCode);
                      }}
                    >
                      <Search size={15} /> Track this request
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        pending.current = null;
                        setReceipt(null);
                        setDescription("");
                        setAddressLandmark("");
                      }}
                    >
                      Submit another request
                    </Button>
                  </div>
                </div>
              ) : (
                <form className="civic-sos-form" onSubmit={handleSubmit}>
                  <div className="civic-form-notice">
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>
                      In immediate danger? <a className="track-link-inline" href="tel:112">Call 112</a>.
                    </span>
                  </div>

                  {submitError && (
                    <div role="alert" className="error-banner">
                      {submitError}
                    </div>
                  )}

                  <div className="civic-form-row">
                    <div className="form-field">
                      <label htmlFor="sos-name">Caller / Affected Person Name *</label>
                      <Input
                        id="sos-name"
                        required
                        minLength={2}
                        maxLength={100}
                        placeholder="e.g. Ramesh Kumar"
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="sos-phone">Contact Phone Number *</label>
                      <Input
                        id="sos-phone"
                        required
                        placeholder="+91 98XXXXXXXX"
                        value={reporterPhone}
                        onChange={(e) => setReporterPhone(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="civic-form-row">
                    <div className="form-field">
                      <label htmlFor="sos-category">Emergency Type *</label>
                      <select
                        id="sos-category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                      >
                        {CATEGORIES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-field">
                      <label htmlFor="sos-urgency">Urgency Level *</label>
                      <select
                        id="sos-urgency"
                        value={urgency}
                        onChange={(e) => setUrgency(e.target.value)}
                      >
                        {URGENCY_LEVELS.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="civic-form-row-3">
                    <div className="form-field">
                      <label htmlFor="sos-people">People Stranded *</label>
                      <Input
                        id="sos-people"
                        type="number"
                        min={1}
                        max={500}
                        required
                        value={peopleCount}
                        onChange={(e) => setPeopleCount(Number(e.target.value))}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="sos-vulnerable">
                        Elderly / Children / Disabled
                      </label>
                      <Input
                        id="sos-vulnerable"
                        type="number"
                        min={0}
                        max={500}
                        value={vulnerableCount}
                        onChange={(e) => setVulnerableCount(Number(e.target.value))}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="sos-water">Water / Access Condition</label>
                      <select
                        id="sos-water"
                        value={waterLevel}
                        onChange={(e) => setWaterLevel(e.target.value)}
                      >
                        {WATER_LEVELS.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="civic-form-row">
                    <div className="form-field">
                      <label htmlFor="sos-district">Affected City / Locality *</label>
                      <Input
                        id="sos-district"
                        required
                        placeholder="e.g. Patna"
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="sos-landmark">
                        Address / Ward / Nearest Landmark *
                      </label>
                      <Input
                        id="sos-landmark"
                        required
                        minLength={4}
                        placeholder="e.g. Near Gandhi Maidan Gate 4, Ward 18"
                        value={addressLandmark}
                        onChange={(e) => setAddressLandmark(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="civic-form-row">
                    <div className="form-field">
                      <label htmlFor="sos-lat">Latitude *</label>
                      <Input
                        id="sos-lat"
                        type="number"
                        step="0.000001"
                        required
                        value={latitude}
                        onChange={(e) => setLatitude(Number(e.target.value))}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="sos-lng">Longitude *</label>
                      <Input
                        id="sos-lng"
                        type="number"
                        step="0.000001"
                        required
                        value={longitude}
                        onChange={(e) => setLongitude(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div className="civic-need-checks">
                    <span>Immediate Needs:</span>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={needsBoat}
                        onChange={(e) => setNeedsBoat(e.target.checked)}
                      />
                      Rescue Boat / Evacuation
                    </label>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={needsMedical}
                        onChange={(e) => setNeedsMedical(e.target.checked)}
                      />
                      Medical / First Aid
                    </label>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={needsFoodWater}
                        onChange={(e) => setNeedsFoodWater(e.target.checked)}
                      />
                      Food &amp; Clean Water
                    </label>
                  </div>

                  <div className="form-field">
                    <label htmlFor="sos-medical-notes">
                      Medical / Special Assistance Details (Optional)
                    </label>
                    <Input
                      id="sos-medical-notes"
                      placeholder="e.g. 1 dialysis patient, insulin required, infant"
                      value={medicalNeeds}
                      onChange={(e) => setMedicalNeeds(e.target.value)}
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="sos-description">Situation Description *</label>
                    <textarea
                      id="sos-description"
                      className="input"
                      rows={3}
                      required
                      minLength={10}
                      maxLength={1200}
                      placeholder="Describe water depth, structural safety, floor level, and best access approach..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <div className="civic-form-actions">
                    <Button
                      type="submit"
                      className="button-emergency"
                      disabled={submitting}
                    >
                      <Send size={16} aria-hidden="true" />
                      {submitting
                        ? "Submitting Emergency Request…"
                        : "Submit Rescue Request"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={locating}
                      onClick={detectGps}
                    >
                      <LocateFixed size={16} aria-hidden="true" />
                      {locating ? "Detecting GPS…" : "Use My GPS Coordinates"}
                    </Button>
                  </div>
                </form>
              )}
            </div>

            <div className="civic-picker-column">
              <div className="civic-picker-head">
                <div>
                  <h3>Where is help needed?</h3>
                  <p>
                    Tap the map to mark the location where help is needed.
                  </p>
                </div>
                <span className="civic-coord-pill">
                  {latitude.toFixed(4)}, {longitude.toFixed(4)}
                </span>
              </div>
              <RescueGisMap
                mode="picker"
                height={470}
                center={{ latitude, longitude }}
                initialZoom={12}
                pickedPoint={{ latitude, longitude }}
                onPickPoint={(pt) => {
                  setLatitude(pt.latitude);
                  setLongitude(pt.longitude);
                }}
                clusters={demand.clusters}
              />
            </div>
          </div>
        )}

        {/* TAB 2: TRACK RESCUE REQUEST */}
        {activeTab === "track" && (
          <div className="civic-track-panel">
            <form
              className="civic-track-form"
              onSubmit={(e) => {
                e.preventDefault();
                void runTrackLookup(trackCode);
              }}
            >
              <div className="form-field" style={{ flex: 1 }}>
                <label htmlFor="track-code-input">SOS Reference Tracking Code</label>
                <Input
                  id="track-code-input"
                  placeholder="Enter code (e.g. SOS-2026-A1B2C3)"
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={trackingLoading}>
                <Search size={16} />
                {trackingLoading ? "Checking…" : "Check Status"}
              </Button>
            </form>

            {trackError && (
              <p role="alert" className="error-banner">
                {trackError}
              </p>
            )}

            {trackResult && (
              <div className="civic-track-result">
                <div className="civic-track-head">
                  <div>
                    <span className="civic-kicker">REQUEST REFERENCE</span>
                    <h3>{trackResult.trackingCode}</h3>
                    <p>
                      {trackResult.addressLandmark}, {trackResult.district} · Contact{" "}
                      {trackResult.maskedPhone}
                    </p>
                  </div>
                  <div className="civic-track-badges">
                    <span className={`civic-badge urgency-${trackResult.urgency.toLowerCase()}`}>
                      {trackResult.urgency}
                    </span>
                    <span className="civic-badge status-active">
                      {formatLabel(trackResult.status)}
                    </span>
                  </div>
                </div>

                {/* Progress Stepper */}
                <ol className="civic-stepper" aria-label="Rescue request progress">
                  {STATUS_STEPS.map((step, idx) => {
                    const currentIdx = statusStepIndex[trackResult.status] ?? 0;
                    const done = idx <= currentIdx;
                    return (
                      <li key={step.key} className={done ? "is-done" : ""}>
                        <span className="civic-step-dot">{idx + 1}</span>
                        <span>{step.label}</span>
                      </li>
                    );
                  })}
                </ol>

                <dl className="civic-track-details">
                  <div>
                    <dt>Category</dt>
                    <dd>{formatLabel(trackResult.category)}</dd>
                  </div>
                  <div>
                    <dt>People</dt>
                    <dd>
                      {trackResult.peopleCount} total ({trackResult.vulnerableCount}{" "}
                      vulnerable)
                    </dd>
                  </div>
                  <div>
                    <dt>Cluster</dt>
                    <dd>
                      {trackResult.cluster
                        ? `${trackResult.cluster.clusterCode} (Score ${trackResult.cluster.priorityScore}/100)`
                        : "Pending clustering"}
                    </dd>
                  </div>
                  <div>
                    <dt>Assigned Operation</dt>
                    <dd>
                      {trackResult.assignedOperation
                        ? `${trackResult.assignedOperation.operationCode} — ${trackResult.assignedOperation.title}`
                        : "Awaiting operator deployment"}
                    </dd>
                  </div>
                </dl>

                {trackResult.assignedOperation &&
                  trackResult.assignedOperation.teams.length > 0 && (
                    <div className="civic-assigned-teams">
                      <strong>Mobilized Rescue Teams:</strong>{" "}
                      {trackResult.assignedOperation.teams
                        .map(
                          (t) =>
                            `${t.rescueTeam.name} (${t.rescueTeam.organizationType})`,
                        )
                        .join(", ")}
                    </div>
                  )}

                <div className="civic-timeline">
                  <h4>Updates from the response team</h4>
                  <ul>
                    {trackResult.events.map((ev) => (
                      <li key={ev.id}>
                        <div>
                          <strong>{formatLabel(ev.status)}</strong>
                          <span>
                            <Clock size={12} aria-hidden="true" />{" "}
                            {formatIst.format(new Date(ev.createdAt))} IST
                          </span>
                        </div>
                        <p>{ev.note}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PUBLIC ANONYMIZED DEMAND MAP */}
        {activeTab === "map" && (
          <>
      {/* Live Situation KPIs */}
      <div className="civic-kpi-strip" aria-label="Live rescue demand overview">
        <div className="civic-kpi-card">
          <span className="civic-kpi-label">Active SOS requests</span>
          <strong className="civic-kpi-value">{demand.summary.activeRequests}</strong>
          <small>Requests received</small>
        </div>
        <div className="civic-kpi-card">
          <span className="civic-kpi-label">People awaiting rescue</span>
          <strong className="civic-kpi-value">
            {demand.summary.peopleAwaitingRescue}
          </strong>
          <small>
            {demand.summary.vulnerableAwaitingRescue} vulnerable (children / elderly / medical)
          </small>
        </div>
        <div className="civic-kpi-card">
          <span className="civic-kpi-label">Groups of nearby requests</span>
          <strong className="civic-kpi-value">{demand.summary.activeClusters}</strong>
          <small>Grouped for coordination</small>
        </div>
        <div className="civic-kpi-card is-positive">
          <span className="civic-kpi-label">Requests resolved</span>
          <strong className="civic-kpi-value">{demand.summary.rescuedCount}</strong>
          <small>Confirmed safe / evacuated</small>
        </div>
      </div>

          <div className="civic-public-map-grid">
            <RescueGisMap
              mode="public"
              height={460}
              center={mapCenter}
              initialZoom={12}
              clusters={demand.clusters}
              selectedClusterId={selectedCluster?.id ?? null}
              onSelectCluster={setSelectedPublicClusterId}
            />
            <aside className="civic-cluster-sidebar">
              <div className="civic-cluster-sidebar-head">
                <h3>Active Demand Clusters</h3>
                <p>
                  Anonymized spatial demand summary. Personal names and phone numbers
                  are withheld for citizen privacy.
                </p>
              </div>
              {demand.clusters.length === 0 ? (
                <p className="public-copy">
                  No active clustered demand zones at this time.
                </p>
              ) : (
                <ul className="civic-cluster-list">
                  {demand.clusters.map((cluster) => (
                    <li key={cluster.id}>
                      <button
                        type="button"
                        className={`civic-cluster-card ${
                          selectedCluster?.id === cluster.id ? "is-selected" : ""
                        }`}
                        onClick={() => setSelectedPublicClusterId(cluster.id)}
                      >
                        <div className="civic-cluster-card-top">
                          <strong>{cluster.clusterCode}</strong>
                          <span
                            className={`civic-score-pill tier-${
                              cluster.priorityScore >= 75
                                ? "critical"
                                : cluster.priorityScore >= 50
                                  ? "high"
                                  : "medium"
                            }`}
                          >
                            Score {cluster.priorityScore}
                          </span>
                        </div>
                        <p className="civic-cluster-title">{cluster.title}</p>
                        <div className="civic-cluster-meta">
                          <span>
                            <Users size={13} aria-hidden="true" />{" "}
                            {cluster.totalPeople} people
                          </span>
                          <span>{cluster.requestCount} SOS calls</span>
                          <span>{formatLabel(cluster.status)}</span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
          </>
        )}
      </div>
    </section>
  );
}
