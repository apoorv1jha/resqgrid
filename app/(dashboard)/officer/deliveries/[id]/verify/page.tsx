import { VerifyPage } from "@/features/deliveries/pages";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <VerifyPage id={(await params).id} />;
}
