"use client";
import { Button } from "@/components/ui/button";
export default function ErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="page-error">
      <h1>We couldn’t load this workspace.</h1>
      <p>
        Check your connection and try again. If the problem continues, contact
        your administrator.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
