import { DiscrepancyPage } from "@/features/deliveries/pages";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <DiscrepancyPage id={(await params).id} />;
}
