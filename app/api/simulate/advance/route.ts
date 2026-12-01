import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { tick, timers } from "@/lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Demo helper: pretend the silence window has passed for one campaign, then run the scheduler.
 * Body: { campaign_id }. Only moves the waiting clock; every rule still applies.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const id = String(body.campaign_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false, error: "campaign_id is required." }, { status: 400 });
  const t = timers();
  const minutes = Math.max(t.remind, t.noResp) + 1;
  await sql()`update gl_invitations set awaiting_since = awaiting_since - make_interval(mins => ${minutes}::int)
              where campaign_id = ${id} and status = 'AWAITING_REPLY' and awaiting_since is not null`;
  return NextResponse.json({ ok: true, advanced_minutes: minutes, tick: await tick(45_000) });
}
