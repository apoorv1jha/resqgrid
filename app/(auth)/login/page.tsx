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
          <h1 id="sign-in-title">Response team workspace</h1>
          <p>Review requests from residents, coordinate teams and check supplies for your area.</p>
          <Link href="/#request-help" className="public-phone">
            Need help yourself? Request rescue <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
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
            Need a staff account? Contact your ResQGrid administrator.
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
