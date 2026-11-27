import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { SectionHead } from "@/components/section-head";

type Action = {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
};

export function WorkspaceActions({
  title,
  actions,
}: {
  title: string;
  actions: Action[];
}) {
  return (
    <section className="workspace-actions" aria-label={title}>
      <SectionHead title={title} />
      <div className="action-cards">
        {actions.map(({ href, title, description, icon: Icon }) => (
          <Link href={href} key={href} className="action-card">
            <div className="action-card-top">
              <Icon size={19} aria-hidden="true" />
              <ArrowUpRight size={17} aria-hidden="true" />
            </div>
            <h3>{title}</h3>
            <p>{description}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
