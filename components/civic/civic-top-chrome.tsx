"use client";

import { useEffect, useState } from "react";
import { Radio } from "lucide-react";

export type TickerItem = {
  id: string;
  severity: "CRITICAL" | "WARNING" | "INFO";
  label: string;
  text: string;
};

export function CivicTopChrome({ items }: { items: TickerItem[] }) {
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      if (max <= 0) {
        setScrollPct(0);
        return;
      }
      setScrollPct(Math.min(100, Math.max(0, (window.scrollY / max) * 100)));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (items.length === 0) {
    return (
      <div className="civic-scroll-track" aria-hidden="true">
        <div className="civic-scroll-fill" style={{ width: `${scrollPct}%` }} />
      </div>
    );
  }

  return (
    <>
      <div className="civic-scroll-track" aria-hidden="true">
        <div className="civic-scroll-fill" style={{ width: `${scrollPct}%` }} />
      </div>

      <div className="civic-ticker-bar" role="region" aria-label="Live flood telemetry and alerts">
        <div className="civic-ticker-badge">
          <span className="civic-live-dot" aria-hidden="true" />
          <Radio size={12} aria-hidden="true" />
          <span>LIVE COMMAND FEED</span>
        </div>
        <div className="civic-ticker-viewport">
          <div className="civic-ticker-track">
            {items.map((item) => (
              <span key={item.id} className="civic-ticker-item">
                <span className={`civic-ticker-tag sev-${item.severity.toLowerCase()}`}>
                  {item.label}
                </span>
                <span>{item.text}</span>
              </span>
            ))}
            {items.map((item) => (
              <span
                key={`dupe-${item.id}`}
                className="civic-ticker-item civic-ticker-dupe"
                aria-hidden="true"
              >
                <span className={`civic-ticker-tag sev-${item.severity.toLowerCase()}`}>
                  {item.label}
                </span>
                <span>{item.text}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
