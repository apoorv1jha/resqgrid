import {
  Bell,
  CircleHelp,
  LifeBuoy,
  MapPin,
  Newspaper,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { SectionHead } from "@/components/section-head";
import type { publishedBulletins } from "@/services/public-information";
import type { BulletinKind } from "./kinds";

import { OfficialAlerts } from "./official-alerts";

type Bulletin = Awaited<ReturnType<typeof publishedBulletins>>[number];

const topics = [
  {
    kind: "UPDATE",
    id: "flood-updates",
    title: "Latest updates",
    icon: Newspaper,
    empty: "No updates have been published for this view.",
  },
  {
    kind: "CAMP",
    id: "relief-camps",
    title: "Relief camps",
    icon: MapPin,
    empty: "No relief camp information has been published for this view.",
  },
  {
    kind: "CONTACT",
    id: "emergency-contacts",
    title: "Emergency contacts",
    icon: Phone,
    empty: "No emergency contacts have been published for this view.",
  },
  {
    kind: "SAFETY",
    id: "safety-guidance",
    title: "Safety guidance",
    icon: ShieldCheck,
    empty: "No safety guidance has been published for this view.",
  },
  {
    kind: "SUPPORT",
    id: "relief-support",
    title: "Relief and support",
    icon: LifeBuoy,
    empty: "No relief support information has been published for this view.",
  },
] satisfies {
  kind: BulletinKind;
  id: string;
  title: string;
  icon: typeof MapPin;
  empty: string;
}[];

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});
const countFormat = new Intl.NumberFormat("en-IN");

function PublicationDetails({ entry }: { entry: Bulletin }) {
  return (
    <p className="public-meta">
      {entry.district || "All districts"} · {entry.source}
      {entry.publishedAt && (
        <>
          {" "}
          ·{" "}
          <time dateTime={entry.publishedAt.toISOString()}>
            {dateFormat.format(entry.publishedAt)} UTC
          </time>
        </>
      )}
    </p>
  );
}

function BulletinList({ entries }: { entries: Bulletin[] }) {
  return (
    <ul className="public-entry-list">
      {entries.map((entry) => (
        <li key={entry.id}>
          <h3>{entry.title}</h3>
          <p className="public-copy">{entry.details}</p>
          {entry.phone && (
            <a
              className="public-phone"
              href={`tel:${entry.phone.replace(/[^+\d]/g, "")}`}
            >
              <Phone size={16} aria-hidden="true" /> {entry.phone}
            </a>
          )}
          <PublicationDetails entry={entry} />
        </li>
      ))}
    </ul>
  );
}

export function PublicSituation({
  entries,
  district,
  districts,
}: {
  entries: Bulletin[] | null;
  district: string;
  districts: string[];
}) {
  const alerts = entries?.filter((entry) => entry.kind === "ALERT") ?? [];
  const hasDemoEntries =
    entries?.some((entry) => entry.source === "DEMO DATA - DEVELOPMENT ONLY") ??
    false;
  return (
    <section
      className="public-situation"
      id="current-situation"
      aria-labelledby="situation-title"
    >
      {hasDemoEntries && (
        <p className="public-demo-notice" role="note">
          DEMO DATA ONLY: These examples are not official or real-time
          information. Do not rely on them for emergency decisions; replace
          them with locally verified details before deployment.
        </p>
      )}
      <div className="public-situation-head">
        <div className="public-section-title">
          <Bell size={24} aria-hidden="true" />
          <h2 id="situation-title">Current situation</h2>
        </div>
        {districts.length > 0 && (
          <form action="/#current-situation" className="public-filter">
            <label htmlFor="public-district">District</label>
            <select
              id="public-district"
              name="district"
              className="input"
              defaultValue={district}
            >
              <option value="">All districts</option>
              {districts.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <button type="submit" className="button button-outline">
              Apply
            </button>
          </form>
        )}
      </div>
      {entries === null ? (
        <p className="public-copy">
          Flood information is temporarily unavailable. Please check again
          later.
        </p>
      ) : alerts.length ? (
        <BulletinList entries={alerts} />
      ) : (
        <p className="public-copy">No staff-published alerts for this view.</p>
      )}
      <OfficialAlerts initialDistrict={district} />
    </section>
  );
}

export function PublicResources({ entries }: { entries: Bulletin[] | null }) {
  const statistics =
    entries?.filter((entry) => entry.kind === "STATISTIC") ?? [];
  const alerts = entries?.filter((entry) => entry.kind === "ALERT").length ?? 0;
  const camps = entries?.filter((entry) => entry.kind === "CAMP").length ?? 0;
  return (
    <>
      {entries && (alerts > 0 || camps > 0 || statistics.length > 0) && (
        <section
          className="public-resources"
          aria-labelledby="public-totals-title"
        >
          <SectionHead title="Published totals" id="public-totals-title" />
          <dl className="public-totals">
            <div className="card-chai">
              <dt>Active alerts</dt>
              <dd>{countFormat.format(alerts)}</dd>
            </div>
            <div className="card-chai">
              <dt>Relief camp listings</dt>
              <dd>{countFormat.format(camps)}</dd>
            </div>
            {statistics.map((entry) => (
              <div className="card-chai" key={entry.id}>
                <dt>{entry.title}</dt>
                <dd>
                  {entry.value === null ? "" : countFormat.format(entry.value)}
                </dd>
                <dd className="public-copy">{entry.details}</dd>
                <dd>
                  <PublicationDetails entry={entry} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <nav
        className="public-resources"
        aria-labelledby="public-shortcuts-title"
        id="public-resources"
      >
        <SectionHead title="For residents" id="public-shortcuts-title" />
        <div className="public-shortcuts">
          <a href="#current-situation" className="card-chai">
            <Bell size={20} aria-hidden="true" /> Flood alerts
          </a>
          {topics.map(({ id, title, icon: Icon }) => (
            <a href={`#${id}`} className="card-chai" key={id}>
              <Icon size={20} aria-hidden="true" /> {title}
            </a>
          ))}
        </div>
      </nav>
      <div className="public-topic-grid">
        {topics.map(({ kind, id, title, empty, icon: Icon }) => {
          const items = entries?.filter((entry) => entry.kind === kind) ?? [];
          return (
            <section
              className="public-topic card-chai"
              key={id}
              id={id}
              aria-labelledby={`${id}-title`}
            >
              <div className="public-section-title">
                <Icon size={21} aria-hidden="true" />
                <h2 id={`${id}-title`}>{title}</h2>
              </div>
              {items.length > 0 ? (
                <BulletinList
                  entries={kind === "UPDATE" ? items.slice(0, 8) : items}
                />
              ) : (
                <p className="public-copy">
                  {entries ? empty : "Information is temporarily unavailable."}
                </p>
              )}
            </section>
          );
        })}
        <section
          id="about-floodops"
          className="public-topic card-chai"
          aria-labelledby="about-floodops-title"
        >
          <div className="public-section-title">
            <CircleHelp size={21} aria-hidden="true" />
            <h2 id="about-floodops-title">About ResQGrid</h2>
          </div>
          <p className="public-copy">
            ResQGrid helps local response teams coordinate operations, supplies,
            and field deliveries. Authorized staff publish district information
            on this page.
          </p>
          <a href="#how-it-works" className="public-phone">
            See how it works
          </a>
        </section>
      </div>
    </>
  );
}
