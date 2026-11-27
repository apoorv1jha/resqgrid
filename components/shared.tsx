import { LockKeyhole, type LucideIcon } from "lucide-react";

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="32" height="32" fill="none">
          <circle cx="32" cy="32" r="29" fill="#0d2e47" stroke="#e2a748" strokeWidth="2.4" />
          <circle cx="32" cy="32" r="24" fill="#134263" stroke="#7dd3fc" strokeWidth="0.9" strokeOpacity="0.45" />
          <path d="M12 31 L24 21 L34 28 L44 20 L52 31 Z" fill="#1f6f54" />
          <path
            d="M11 38 Q22 33 32 38 T53 38"
            stroke="#e0f2fe"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M13 44 Q23 40 32 44 T51 44"
            stroke="#38bdf8"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M23 34 L41 34 L38 38.5 L26 38.5 Z"
            fill="#f97316"
            stroke="#fff7ed"
            strokeWidth="1.2"
          />
          <line x1="32" y1="24" x2="32" y2="34" stroke="#ffffff" strokeWidth="1.8" />
          <path d="M32 24 L38 27 L32 29.5 Z" fill="#fef08a" />
        </svg>
      </span>
      <span className="brand-text">
        <span>
          ResQ<span className="brand-accent">Grid</span>
        </span>
        <small>STATE DISASTER &amp; FLOOD RESPONSE</small>
      </span>
    </div>
  );
}

export function EmptyState({
  icon: Icon = LockKeyhole,
  title,
  description,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={25} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
