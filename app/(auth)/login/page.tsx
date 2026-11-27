import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ArrowUpRight, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/shared";
import { ThemeToggle } from "@/components/layout/controls";
import { LoginForm } from "@/features/auth/login-form";
import { currentUser } from "@/lib/permissions";
import { dashboardFor } from "@/lib/policy";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (
    process.env.NEXTAUTH_SECRET &&
    process.env.DATABASE_URL &&
    process.env.NEXTAUTH_URL
  ) {
    const user = await currentUser();
    if (user) redirect(dashboardFor[user.role]);
  }

  return (
    <div className="sign-in-page">
      <header className="sign-in-header">
        <Link href="/" aria-label="Return to public portal">
          <Brand />
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Link href="/" className="button button-outline button-sm">
            <ArrowLeft size={14} aria-hidden="true" /> Public SOS portal
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main id="main-content" className="sign-in-content">
        <section className="sign-in-intro" aria-labelledby="sign-in-title">
          <span className="civic-kicker">AUTHORIZED EMERGENCY PERSONNEL</span>
          <h1 id="sign-in-title">
            Emergency Operations &amp; Resource Command
          </h1>
          <p>
            Sign in to triage clustered citizen rescue requests, assign NDRF/SDRF
            teams, reserve relief stock, and verify field deliveries.
          </p>
          <ul className="sign-in-role-list">
            <li>
              <strong>Administrators:</strong> Manage staff accounts, depots,
              stock receipts, and audit records.
            </li>
            <li>
              <strong>Authorities:</strong> Triage demand clusters, plan rescue
              operations, reserve inventory, and dispatch teams.
            </li>
            <li>
              <strong>Ground Officers:</strong> Inspect assigned sectors, update
              field rescues, and verify supply deliveries.
            </li>
          </ul>
        </section>
        <section
          className="sign-in-card"
          aria-labelledby="sign-in-form-title"
        >
          <div className="sign-in-card-header">
            <div>
              <h2 id="sign-in-form-title">Official sign-in</h2>
              <p>Use your department credentials issued by the administrator.</p>
            </div>
            <ArrowUpRight size={20} aria-hidden="true" />
          </div>
          <LoginForm />
          <p className="login-help">
            No public staff sign-up. Ask your platform administrator to create
            your account. Residents can submit an SOS from the public portal
            without signing in.
          </p>
          {process.env.NODE_ENV === "development" && (
            <p className="login-help">
              Local setup: run <code>npm run db:seed</code> and use the
              configured <code>SEED_*_EMAIL</code> and{" "}
              <code>SEED_*_PASSWORD</code> values in <code>.env</code>. To
              reset only those local demo accounts, run{" "}
              <code>npm run db:seed -- --reset-seed-credentials</code>.
            </p>
          )}
        </section>
      </main>
      <footer className="sign-in-footer">
        <span>© {new Date().getFullYear()} ResQGrid Emergency Coordination</span>
        <span>
          <ShieldCheck size={15} aria-hidden="true" /> Authorized personnel only
        </span>
      </footer>
    </div>
  );
}
