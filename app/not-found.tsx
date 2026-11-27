import Link from "next/link";
export default function NotFound() {
  return (
    <div className="page-error">
      <span className="section-kicker">404 · PAGE NOT FOUND</span>
      <h1>This page is outside the map.</h1>
      <p>Return to your workspace to continue.</p>
      <Link href="/" className="button button-primary">
        Return to workspace
      </Link>
    </div>
  );
}
