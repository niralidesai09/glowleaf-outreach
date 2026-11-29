import { NextResponse } from "next/server";
import { tick } from "@/lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Scheduler entry point: read replies, send reminders, close silent invites, send summaries. Safe to call often. */
async function run() {
  try {
    return NextResponse.json({ ok: true, at: new Date().toISOString(), ...(await tick()) });
  } catch (e) {
    console.error("tick failed", e);
    return NextResponse.json({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 300) }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
