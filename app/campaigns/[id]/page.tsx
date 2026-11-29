import { notFound } from "next/navigation";
import { getCampaign } from "@/lib/service";
import Dashboard from "./dashboard";

export const dynamic = "force-dynamic";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getCampaign(id).catch(() => null);
  if (!data) notFound();
  return <Dashboard id={id} initial={JSON.parse(JSON.stringify(data))} />;
}
