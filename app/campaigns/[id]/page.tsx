import { notFound } from "next/navigation";
import { after } from "next/server";
import { getCampaign, maybeAutoTick } from "@/lib/service";
import Dashboard from "./dashboard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  after(maybeAutoTick);
  const { id } = await params;
  const data = await getCampaign(id).catch(() => null);
  if (!data) notFound();
  return <Dashboard id={id} initial={JSON.parse(JSON.stringify(data))} />;
}
