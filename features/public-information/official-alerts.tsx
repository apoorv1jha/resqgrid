"use client";

import { useEffect, useState, type FormEvent } from "react";
import { LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { District } from "@/lib/flood-alerts/geography";
import type { officialFloodAlerts } from "@/services/official-flood-alerts";

type Feed = Awaited<ReturnType<typeof officialFloodAlerts>>;
type Selection = District & { matched: string[] };
type LocationResult = { district: District | null; feed: Feed };
const storageKey = "floodops-alert-district";
const timeFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

function time(value: string) {
  return `${timeFormat.format(new Date(value))} IST`;
}

function rememberDistrict({ district, state }: District) {
  try {
    if (district)
      localStorage.setItem(storageKey, JSON.stringify({ district, state }));
    else localStorage.removeItem(storageKey);
  } catch {
    // Location selection also works without browser storage.
  }
}

function districtLabel(value: District) {
  return [value.district, value.state].filter(Boolean).join(", ");
}

export function OfficialAlerts({
  initialDistrict,
}: {
  initialDistrict: string;
}) {
  const [district, setDistrict] = useState(initialDistrict);
  const [selection, setSelection] = useState<Selection>({
    district: initialDistrict,
    state: "",
    matched: [],
  });
  const [feed, setFeed] = useState<Feed | null>(null);
  const [requestFailed, setRequestFailed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const start = window.setTimeout(() => {
      if (initialDistrict) {
        setDistrict(initialDistrict);
        setSelection({ district: initialDistrict, state: "", matched: [] });
        return;
      }
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
        if (
          typeof saved?.district === "string" &&
          saved.district.length <= 120 &&
          typeof saved.state === "string" &&
          saved.state.length <= 120
        ) {
          setDistrict(districtLabel(saved));
          setSelection({
            district: saved.district,
            state: saved.state,
            matched: [],
          });
        }
      } catch {
        // A missing or invalid preference leaves the national view selected.
      }
    }, 0);
    return () => window.clearTimeout(start);
  }, [initialDistrict]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      district: selection.district,
      state: selection.state,
    });
    selection.matched.forEach((key) => query.append("matched", key));

    async function refresh() {
      try {
        const response = await fetch(`/api/public/flood-alerts?${query}`, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10_000),
          ]),
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Flood alerts unavailable.");
        const { data }: { data: Feed } = await response.json();
        if (controller.signal.aborted) return;
        setFeed(data);
        setRequestFailed(false);
      } catch {
        if (!controller.signal.aborted) setRequestFailed(true);
      }
    }

    void refresh();
    const interval = window.setInterval(() => {
      void refresh();
    }, 60_000);
    return () => {
      window.clearInterval(interval);
      controller.abort();
    };
  }, [selection]);

  function selectDistrict(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [name, state = ""] = district
      .split(",", 2)
      .map((part) => part.trim());
    const next = { district: name, state: name ? state : "", matched: [] };
    rememberDistrict(next);
    setNotice("");
    setFeed(null);
    setRequestFailed(false);
    setSelection(next);
  }

  function locate() {
    if (!navigator.geolocation) {
      setNotice("Location access is unavailable. Enter your district below.");
      return;
    }
    setLocating(true);
    setNotice("");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const response = await fetch("/api/public/flood-alerts/location", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              latitude: coords.latitude,
              longitude: coords.longitude,
            }),
            signal: AbortSignal.timeout(16_000),
          });
          if (!response.ok) throw new Error("Could not match location.");
          const { data }: { data: LocationResult } = await response.json();
          const matched = data.feed.alerts
            .filter((alert) => alert.match === "area")
            .map((alert) => alert.key);
          if (!data.district && !matched.length) {
            setNotice(
              "A district could not be identified at this location. Enter your district below.",
            );
            return;
          }
          const place = data.district ?? { district: "", state: "" };
          setDistrict(districtLabel(place));
          setSelection({ ...place, matched });
          setFeed(data.feed);
          setRequestFailed(false);
          if (data.district) rememberDistrict(place);
          setNotice(
            data.district
              ? `Location matched to ${place.district}, ${place.state}. Check that the district is correct.`
              : "Showing alerts whose published area matches this location.",
          );
        } catch {
          setNotice(
            "Location lookup is temporarily unavailable. Enter your district below.",
          );
        } finally {
          setLocating(false);
        }
      },
      () => {
        setNotice(
          "Location is unavailable or permission was declined. Enter your district below.",
        );
        setLocating(false);
      },
      { timeout: 12_000, maximumAge: 60_000 },
    );
  }

  const area =
    districtLabel(selection) ||
    (selection.matched.length ? "Current location" : "All India");
  const delayed = requestFailed || feed?.delayed;
  return (
    <section
      className="official-alerts"
      aria-labelledby="official-alerts-title"
    >
      <div className="public-situation-head">
        <div>
          <h3 id="official-alerts-title">Official flood alerts</h3>
          <p className="public-meta">NDMA SACHET · {area}</p>
        </div>
        <Button
          variant="outline"
          type="button"
          disabled={locating}
          onClick={locate}
        >
          <LocateFixed size={17} aria-hidden="true" />
          {locating ? "Finding location…" : "Use my location"}
        </Button>
      </div>
      <form
        onSubmit={selectDistrict}
        className="public-filter official-alert-filter"
      >
        <label htmlFor="official-alert-area">Official alert area</label>
        <input
          id="official-alert-area"
          value={district}
          onChange={(event) => setDistrict(event.target.value)}
          placeholder="District, state (optional)"
          maxLength={120}
          className="input"
        />
        <Button variant="outline" type="submit">
          Show alerts
        </Button>
      </form>
      {notice && (
        <p className="public-copy" role="status">
          {notice}
        </p>
      )}
      {delayed && (
        <p className="public-copy official-feed-delayed">
          <strong>Feed delayed.</strong> Recent alerts may be missing. Check the
          official source for the latest information.
        </p>
      )}
      {feed?.lastSync && (
        <p className="public-meta">
          Last successful sync {time(feed.lastSync)}
        </p>
      )}
      {!feed && !requestFailed && (
        <p className="public-copy">Checking official alerts…</p>
      )}
      {feed && !feed.total && !delayed && (
        <p className="public-copy">
          No current official flood alerts matched this area.
        </p>
      )}
      {feed && feed.alerts.length > 0 && (
        <ul className="public-entry-list">
          {feed.alerts.map((alert) => (
            <li key={alert.key}>
              <h4>{alert.headline}</h4>
              <p className="public-meta">
                {alert.sender} · Issued {time(alert.sentAt)}
                {alert.expiresAt ? (
                  <> · Expires {time(alert.expiresAt)}</>
                ) : (
                  " · Expiry unavailable from source"
                )}
              </p>
              <p className="public-meta">
                {[
                  alert.match === "area"
                    ? "Matches the published alert area"
                    : alert.match === "district"
                      ? "District match"
                      : "",
                  alert.severity,
                  alert.certainty,
                  ...alert.areas,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {alert.details && alert.details !== alert.headline && (
                <p className="public-copy">{alert.details}</p>
              )}
              {alert.instructions && (
                <p className="public-copy">{alert.instructions}</p>
              )}
              <a className="official-source" href={alert.origin}>
                Issued alert
              </a>
            </li>
          ))}
        </ul>
      )}
      {feed && feed.total > feed.alerts.length && (
        <p className="public-meta">
          Showing the {feed.alerts.length} most recent of {feed.total} matching
          alerts.
        </p>
      )}
      <a className="official-source" href="https://sachet.ndma.gov.in/">
        View NDMA SACHET
      </a>
    </section>
  );
}
