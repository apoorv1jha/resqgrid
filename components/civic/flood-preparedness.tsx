import {
  Droplets,
  Gauge,
  HeartPulse,
  Home,
  LifeBuoy,
  PhoneCall,
  ShieldCheck,
} from "lucide-react";

const STAGES = [
  {
    code: "STAGE 01",
    phase: "Pre-Flood Readiness",
    title: "Before Water Rises: Household & Document Prep",
    accent: "stage-prep",
    cards: [
      {
        icon: ShieldCheck,
        title: "72-Hour Emergency Go-Bag",
        points: [
          "Seal Aadhaar/ID papers, ration cards, and bank passbooks in waterproof pouches.",
          "Pack ORS packets, chlorine water tablets, dry food, torch, spare powerbank.",
          "Keep regular prescription medicines (BP, diabetes, asthma) accessible near the exit.",
        ],
      },
      {
        icon: Gauge,
        title: "Official River Gauge Thresholds",
        points: [
          "Yellow Watch: Monitor SDMA/CWC river bulletins and confirm nearest relief shelter.",
          "Orange Alert: Embankment seepage risk — move children, elderly, and patients early.",
          "Red Warning: Danger mark crossed — evacuate immediately via official safe corridors.",
        ],
      },
      {
        icon: Home,
        title: "Home, Power & Livestock Safety",
        points: [
          "Switch off main MCB electrical breaker and shut LPG regulator before evacuation.",
          "Elevate food grain sacks and seed stock above flood waterline marks.",
          "Untie cattle and livestock so they can move toward designated high ground.",
        ],
      },
    ],
  },
  {
    code: "STAGE 02",
    phase: "Active Emergency",
    title: "During Flooding: Verified SOS & Evacuation Protocol",
    accent: "stage-sos",
    cards: [
      {
        icon: LifeBuoy,
        title: "Use GPS Pinning in Citizen SOS",
        points: [
          "Tap Use My GPS or place a pin on the map even when road names are submerged.",
          "Report exact headcount, infants, elderly, or wheelchair medical assistance needs.",
          "Save your SOS tracking code (SOS-YYYY-XXXXXX) to follow team assignment live.",
        ],
      },
      {
        icon: PhoneCall,
        title: "Priority Helpline Escalation",
        points: [
          "Call Unified Emergency Response 112 or State Control Room 1070 for immediate danger.",
          "Do not walk or drive across fast-flowing water deeper than 15 cm (6 inches).",
          "Stay clear of fallen overhead lines, submerged transformers, and eroded embankments.",
        ],
      },
      {
        icon: HeartPulse,
        title: "Night & Rooftop Signalling",
        points: [
          "Move to the highest reinforced floor or roof Terrace if indoor water crosses knee height.",
          "Keep phone battery in low-power mode and flash torchlight for boat rescue crews.",
          "Wait for official NDRF/SDRF boat crews rather than boarding unstable makeshift rafts.",
        ],
      },
    ],
  },
] as const;

export function FloodPreparednessSection() {
  return (
    <section
      id="preparedness-protocol"
      className="civic-prep-section"
      aria-labelledby="preparedness-title"
    >
      <div className="section-head">
        <div>
          <span className="civic-kicker">CITIZEN SAFETY PROTOCOL · NDMA / SDMA ADVISORY</span>
          <h2 id="preparedness-title">
            Flood preparedness &amp; emergency response guide
          </h2>
        </div>
        <span className="civic-prep-helpline">
          <Droplets size={15} aria-hidden="true" />
          24x7 Control Desk: 112 / 1070
        </span>
      </div>

      <div className="civic-stage-stack">
        {STAGES.map((stage) => (
          <div key={stage.code} className={`civic-stage-block ${stage.accent}`}>
            <div className="civic-stage-header">
              <span className="civic-stage-badge">
                {stage.code} · {stage.phase}
              </span>
              <h3>{stage.title}</h3>
            </div>
            <div className="civic-prep-grid">
              {stage.cards.map((card) => {
                const Icon = card.icon;
                return (
                  <article key={card.title} className="civic-prep-card">
                    <div className="civic-prep-card-head">
                      <span className="civic-prep-icon" aria-hidden="true">
                        <Icon size={17} />
                      </span>
                      <h4>{card.title}</h4>
                    </div>
                    <ul>
                      {card.points.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
