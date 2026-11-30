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
import { FloodPreparednessSection } from "@/components/civic/flood-preparedness";
import {
  PublicResources,
  PublicSituation,
} from "@/features/public-information/public-feed";
import { CitizenRescueHub } from "@/features/public-rescue/citizen-portal";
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
    title: "Save your tracking code",
    description:
      "You’ll get a code when your request is saved. Keep it handy so you can check back.",
    icon: ShieldAlert,
  },
  {
    title: "Your area is reviewed",
    description:
      "Coordinators can see nearby requests together and plan which teams and supplies are needed.",
    icon: MapPinned,
  },
  {
    title: "Check for updates",
    description:
      "Open “Track a request” with your code to see the latest update from the response team.",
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

  return (
    <div className="landing-page">
      <div className="help-line">
        <div className="help-line-inner">
          <a href="tel:112"><PhoneCall size={15} aria-hidden="true" /> Emergency <strong>112</strong></a>
          <a href="tel:1070">State disaster helpline <strong>1070</strong></a>
        </div>
      </div>
      <header className="landing-header">
        <div className="landing-header-inner">
          <Brand />
          <nav className="landing-nav" aria-label="Landing page">
            <a href="#current-situation">Flood updates</a>
            <a href="#relief-camps">Relief camps</a>
            <a href="#preparedness-protocol">Safety guide</a>
          </nav>
          <div className="resident-header-tools">
            <Link href="/login" className="landing-header-sign-in">
              Official sign-in
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="main-content" className="landing-content">
        <section className="resident-intro" aria-labelledby="landing-title">
          <div className="resident-intro-copy">
            <h1 id="landing-title">Help during <br />a flood<span aria-hidden="true">.</span></h1>
            <p>Request help for yourself or someone nearby. If anyone is in immediate danger, <a href="tel:112">call 112</a>.</p>
            <div className="resident-actions">
              <Button asChild className="button-emergency"><a href="#request-help">Request rescue <ArrowUpRight size={18} aria-hidden="true" /></a></Button>
              <a className="track-link" href="#track-request">Track a request <span aria-hidden="true">→</span></a>
            </div>
          </div>
          <figure className="resident-photo">
            <Image src="/urban-flood-response.jpg" alt="Cars partially submerged on a flooded street" fill loading="eager" sizes="(max-width: 680px) 100vw, 48vw" />
            <figcaption>Illustrative photograph · <a href="https://unsplash.com/license">Unsplash</a></figcaption>
          </figure>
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
            title="After you request help"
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
