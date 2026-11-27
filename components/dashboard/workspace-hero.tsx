import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Radio } from "lucide-react";

export function WorkspaceHero({
  eyebrow,
  title,
  description,
  roleBadge,
  liveLabel = "Command Active",
  metrics = [],
  compact = false,
}: {
  eyebrow: string;
  title: string;
  description: string;
  roleBadge?: string;
  liveLabel?: string;
  metrics?: Array<{ label: string; value: string | number }>;
  compact?: boolean;
}) {
  return (
    <section
      className={`workspace-hero ${compact ? "workspace-hero-compact" : ""}`}
      aria-labelledby="workspace-title"
    >
      <div className="workspace-hero-copy">
        <div className="workspace-hero-hud">
          <div className="workspace-hero-status-group">
            {roleBadge && (
              <span className="workspace-role-badge">{roleBadge}</span>
            )}
            <span className="workspace-live-pill">
              <span className="workspace-live-dot" aria-hidden="true" />
              <Radio size={12} aria-hidden="true" />
              <span>{liveLabel}</span>
            </span>
          </div>
          <div className="workspace-hero-hud-right">
            {metrics.map((metric) => (
              <span key={metric.label} className="workspace-hud-metric">
                <small>{metric.label}</small>
                <strong>{metric.value}</strong>
              </span>
            ))}
            <Link href="/" className="workspace-public-pill">
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Public Portal</span>
            </Link>
          </div>
        </div>

        <span className="workspace-hero-eyebrow">{eyebrow}</span>
        <h1 id="workspace-title">{title}</h1>
        <p>{description}</p>
      </div>
      <figure
        className="workspace-hero-photo"
        style={{ position: "absolute" }}
      >
        <Image
          src="/urban-flood-response.jpg"
          alt="Urban street partially submerged by floodwater"
          fill
          loading="eager"
          sizes="(max-width: 720px) 100vw, 48vw"
        />
        <figcaption>
          NDMA/SDMA Sector View · Flood Telemetry Enabled
        </figcaption>
      </figure>
    </section>
  );
}
