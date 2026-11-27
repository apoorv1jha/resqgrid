import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowUpRight,
  ClipboardCheck,
  MapPinned,
  PhoneCall,
  ShieldAlert,
} from "lucide-react";
import { ThemeToggle } from "@/components/layout/controls";
import { SectionHead } from "@/components/section-head";
import { Brand } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  CivicTopChrome,
  type TickerItem,
} from "@/components/civic/civic-top-chrome";
import { FloodPreparednessSection } from "@/components/civic/flood-preparedness";
import {
  PublicResources,
  PublicSituation,
} from "@/features/public-information/public-feed";
import { CitizenRescueHub } from "@/features/public-rescue/citizen-portal";
import {
  RIVER_GAUGE_STATIONS,
  riverGaugeStatus,
} from "@/lib/rescue/river-gauges";
import { publishedBulletins } from "@/services/public-information";
import { publicRescueDemandOverview } from "@/services/rescue-demand";
import "./landing.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Public Emergency & Flood Rescue Portal",
  description:
    "Submit citizen rescue requests with GPS location, view clustered rescue demand, track response status, and access official flood alerts.",
};

const workflow = [
  {
    title: "1. Citizen SOS Intake",
    description:
      "Affected citizens submit their location pin, stranded headcount, water depth, and medical needs to receive an instant tracking code.",
    icon: ShieldAlert,
  },
  {
    title: "2. Spatial Demand Clustering",
    description:
      "Nearby requests are grouped into weighted priority clusters so coordinators identify high-need zones and resource gaps immediately.",
    icon: MapPinned,
  },
  {
    title: "3. Coordinated Resource Deployment",
    description:
      "Operators match nearest available rescue teams and depot stock to each cluster, track handovers, and confirm field deliveries.",
    icon: ClipboardCheck,
  },
];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ district?: string | string[] }>;
}) {
  const [{ district: requestedDistrict }, bulletins, demandOverview] =
    await Promise.all([
      searchParams,
      publishedBulletins().catch(() => null),
      publicRescueDemandOverview().catch(() => ({
        clusters: [],
        summary: {
          activeRequests: 0,
          peopleAwaitingRescue: 0,
          vulnerableAwaitingRescue: 0,
          activeClusters: 0,
          rescuedCount: 0,
        },
      })),
    ]);

  const districts = Array.from(
    new Set(bulletins?.map((item) => item.district).filter(Boolean)),
  ).sort((left, right) => left.localeCompare(right, "en-IN"));

  const district =
    typeof requestedDistrict === "string" &&
    districts.includes(requestedDistrict)
      ? requestedDistrict
      : "";

  const entries = district
    ? (bulletins?.filter(
        (item) => !item.district || item.district === district,
      ) ?? null)
    : bulletins;

  const serializedDemand = JSON.parse(JSON.stringify(demandOverview));

  const tickerItems: TickerItem[] = [
    ...(demandOverview.summary.activeRequests > 0
      ? [
          {
            id: "sos-summary",
            severity: "CRITICAL" as const,
            label: "ACTIVE SOS",
            text: `${demandOverview.summary.activeRequests} SOS requests (${demandOverview.summary.peopleAwaitingRescue} stranded across ${demandOverview.summary.activeClusters} clusters) · ${demandOverview.summary.rescuedCount} rescued.`,
          },
        ]
      : []),
    ...RIVER_GAUGE_STATIONS.filter((station) => riverGaugeStatus(station) !== "NORMAL").map(
      (station) => ({
        id: `gauge-${station.id}`,
        severity: (riverGaugeStatus(station) === "DANGER" ? "CRITICAL" : "WARNING") as
          | "CRITICAL"
          | "WARNING",
        label: `${riverGaugeStatus(station)} GAUGE`,
        text: `${station.riverName} @ ${station.stationName}: ${station.currentLevelM.toFixed(2)}m (${station.trend}, danger mark ${station.dangerLevelM.toFixed(2)}m).`,
      }),
    ),
    ...(entries ?? []).slice(0, 3).map((item) => ({
      id: `bulletin-${item.id}`,
      severity: (item.kind === "UPDATE" ? "WARNING" : "INFO") as
        | "CRITICAL"
        | "WARNING"
        | "INFO",
      label: item.district || item.kind,
      text: `${item.title} — ${item.details}`,
    })),
    {
      id: "helpline-static",
      severity: "INFO" as const,
      label: "24X7 CONTROL",
      text: "National Emergency 112 · State Flood Control Room 1070 · NDRF / SDRF Dispatch Active.",
    },
  ];

  return (
    <div className="landing-page">
      <CivicTopChrome items={tickerItems} />
      <div className="gov-utility-bar">
        <div className="gov-utility-inner">
          <span>
            PUBLIC EMERGENCY MANAGEMENT PORTAL · FLOOD &amp; DISASTER RESPONSE
          </span>
          <span>
            <PhoneCall size={13} aria-hidden="true" /> Emergency Helpline: 112 /
            1070
          </span>
        </div>
      </div>

      <header className="landing-header">
        <div className="landing-header-inner">
          <Brand />
          <nav className="landing-nav" aria-label="Landing page">
            <a href="#rescue-portal">Request rescue</a>
            <a href="#current-situation">Flood updates</a>
            <a href="#public-resources">Relief camps</a>
            <a href="#preparedness-protocol">Safety guide</a>
            <Link href="/login" className="landing-header-sign-in">
              Official sign-in
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main id="main-content" className="landing-content">
        <section className="gov-hero" aria-labelledby="landing-title">
          <figure
            className="gov-hero-media"
            style={{ position: "absolute" }}
          >
            <Image
              src="/urban-flood-response.jpg"
              alt="Floodwater covering a city street and partially submerging cars"
              fill
              loading="eager"
              sizes="(min-width: 1280px) 1248px, 100vw"
            />
            <figcaption>
              <span>
                Representative flood photograph ·{" "}
                <a
                  href="https://unsplash.com/license"
                  target="_blank"
                  rel="noreferrer"
                >
                  Unsplash
                </a>
              </span>
            </figcaption>
          </figure>
          <div className="gov-hero-shade" aria-hidden="true" />
          <div className="gov-hero-content">
            <div className="gov-hero-copy">
              <span className="civic-kicker">
                PUBLIC FLOOD RESPONSE · RESQGRID
              </span>
              <h1 id="landing-title">
                When the water rises, every minute matters.
              </h1>
              <p>
                Share your location, request rescue support, and follow your
                report as local teams coordinate the response. Find official
                flood alerts and relief resources in one place.
              </p>
              <div className="landing-actions">
                <Button asChild className="button-emergency">
                  <a href="#rescue-portal">
                    <ShieldAlert size={16} aria-hidden="true" />
                    Request rescue
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href="#current-situation">Check flood alerts</a>
                </Button>
              </div>
            </div>
            <aside className="landing-emergency-panel" aria-label="Emergency contacts">
              <span className="landing-emergency-kicker">
                IF YOU ARE IN IMMEDIATE DANGER
              </span>
              <h2>Call for help first.</h2>
              <p>
                Rescue requests are not a replacement for emergency services.
              </p>
              <div className="landing-emergency-numbers">
                <a href="tel:112">
                  <span>Emergency response</span>
                  <strong>112</strong>
                </a>
                <a href="tel:1070">
                  <span>State disaster helpline</span>
                  <strong>1070</strong>
                </a>
              </div>
              <a className="landing-emergency-request" href="#rescue-portal">
                Or submit a rescue request
                <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </aside>
          </div>
        </section>

        <CitizenRescueHub initialDemand={serializedDemand} />

        <PublicSituation
          entries={entries}
          district={district}
          districts={districts}
        />

        <PublicResources entries={entries} />

        <FloodPreparednessSection />

        <section
          id="how-it-works"
          className="landing-workflow"
          aria-labelledby="workflow-title"
        >
          <SectionHead
            title="How emergency coordination works"
            id="workflow-title"
          />
          <ol className="landing-steps">
            {workflow.map(({ title, description, icon: Icon }) => (
              <li key={title}>
                <Icon aria-hidden="true" size={24} strokeWidth={1.7} />
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-brand">
            <Brand />
            <p>Public emergency and flood response coordination.</p>
          </div>
          <div className="landing-footer-emergency">
            <PhoneCall size={16} aria-hidden="true" />
            <span>Emergency:</span>
            <a href="tel:112">112</a>
            <span aria-hidden="true">·</span>
            <a href="tel:1070">1070</a>
          </div>
          <Link className="landing-footer-sign-in" href="/login">
            Official sign-in <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </footer>
    </div>
  );
}
