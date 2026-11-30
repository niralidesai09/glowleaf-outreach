import { after } from "next/server";
import { maybeAutoTick } from "@/lib/service";
import { NextResponse } from "next/server";
import { getCampaign } from "@/lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  after(maybeAutoTick);
  try {
    const { id } = await params;
    const data = await getCampaign(id);
    if (!data) return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
    return NextResponse.json({
      campaign: data.campaign,
      done: data.done,
      summary: data.summary,
      invitations: data.invitations.map((i) => ({
        id: i.id, invite_id: i.invite_id, creator_id: i.creator_id, creator_name: i.creator_name, creator_email: i.creator_email,
        status: i.status, standard_fee: i.standard_fee, max_fee: i.max_fee, offered_fee: i.offered_fee, final_fee: i.final_fee,
        counter_used: i.counter_used, clarify_used: i.clarify_used, reminder_sent: i.reminder_sent, suppressed: i.suppressed,
        note: i.note, escalation_reason: i.escalation_reason, updated_at: i.updated_at,
        campaign_name: i.campaign_name, niche: i.niche, manager_email: i.manager_email,
      })),
      messages: data.messages,
      events: data.events,
    });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message ?? e) }, { status: 503 });
  }
}
