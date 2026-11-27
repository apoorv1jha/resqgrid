import Link from "next/link";
import { redirect } from "next/navigation";
import { SectionHead } from "@/components/section-head";
import { Button } from "@/components/ui/button";
import { BulletinEditor } from "@/features/public-information/editor";
import { bulletinKinds } from "@/features/public-information/kinds";
import { changePublicInformationPublication } from "@/features/public-information/actions";
import { dashboardUser } from "@/lib/permissions";
import { staffBulletins } from "@/services/public-information";

const feedback: Record<string, string> = {
  changed:
    "This item changed. Review it before updating its publication status.",
  saved: "Draft saved. Publish it when it is ready.",
  published: "Published to the public page.",
  withdrawn: "Removed from the public page.",
  expired: "Move the expiry date forward before publishing.",
  missing: "This item could not be found.",
  failed: "The change could not be saved. Try again.",
  invalid: "The publication request was invalid.",
  unchanged: "The publication status is already up to date.",
};

export default async function PublicInformationPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; status?: string }>;
}) {
  const user = await dashboardUser();
  if (user.role === "GROUND_OFFICER") redirect("/officer?access=denied");
  const [{ edit, status }, entries] = await Promise.all([
    searchParams,
    staffBulletins(),
  ]);
  const item = entries.find((entry) => entry.id === edit);
  const draft = item
    ? {
        id: item.id,
        revision: item.updatedAt.toISOString(),
        kind: item.kind,
        title: item.title,
        details: item.details,
        district: item.district,
        source: item.source,
        phone: item.phone,
        value: item.value,
        expiry: item.expiresAt
          ? new Date(item.expiresAt.getTime() - 1).toISOString().slice(0, 10)
          : "",
      }
    : undefined;
  const now = new Date();

  return (
    <div className="grid gap-6">
      <SectionHead title="Public information">
        Prepare and publish district updates for the public flood information
        hub.
      </SectionHead>
      <div>
        <Link href="/" className="underline underline-offset-4">
          View public page
        </Link>
      </div>
      {status && Object.hasOwn(feedback, status) && (
        <p role="status">{feedback[status]}</p>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section id="editor" className="card-chai grid gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {draft ? "Edit item" : "Create draft"}
            </h2>
            {draft && (
              <Link href="/public-information#editor" className="underline">
                New draft
              </Link>
            )}
          </div>
          <BulletinEditor key={draft?.id ?? "new"} draft={draft} />
        </section>
        <section className="card-chai grid gap-4 p-5">
          <h2 className="text-lg font-semibold">Publication queue</h2>
          {entries.length === 0 && (
            <p className="inventory-muted">No drafts or published items yet.</p>
          )}
          <ul className="divide-y divide-[var(--workspace-line)]">
            {entries.map((entry) => {
              const expired = entry.expiresAt && entry.expiresAt <= now;
              const state = expired
                ? "Expired"
                : entry.publishedAt
                  ? "Published"
                  : "Draft";
              return (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0"
                >
                  <div className="min-w-0 break-words">
                    <p className="font-semibold">{entry.title}</p>
                    <p className="inventory-muted">
                      {bulletinKinds[entry.kind]} ·{" "}
                      {entry.district || "All districts"} · {state}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="sm">
                      <Link
                        href={`/public-information?edit=${entry.id}#editor`}
                      >
                        Edit
                      </Link>
                    </Button>
                    <form action={changePublicInformationPublication}>
                      <input type="hidden" name="id" value={entry.id} />
                      <input
                        type="hidden"
                        name="revision"
                        value={entry.updatedAt.toISOString()}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        name="intent"
                        value={entry.publishedAt ? "withdraw" : "publish"}
                        disabled={Boolean(expired && !entry.publishedAt)}
                      >
                        {entry.publishedAt ? "Withdraw" : "Publish"}
                      </Button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
