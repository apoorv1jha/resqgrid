import type { Metadata } from "next";
import Link from "next/link";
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
      "Open “Track status” with your code to see the latest update from the response team.",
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
        <header className="rescue-masthead">
          <div>
            <h1>Flood assistance</h1>
            <p>Report where help is needed, or follow a request you’ve already sent.</p>
          </div>
          <div className="rescue-directory" aria-label="Emergency phone numbers">
            <a href="tel:112"><span><PhoneCall size={16} aria-hidden="true" /> Emergency response</span><strong>112</strong></a>
            <a href="tel:1070"><span>State disaster helpline</span><strong>1070</strong></a>
          </div>
        </header>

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
