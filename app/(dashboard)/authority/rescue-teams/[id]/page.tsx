import { TeamPage } from "@/features/operations/pages";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <TeamPage role="AUTHORITY" id={(await params).id} />;
}
