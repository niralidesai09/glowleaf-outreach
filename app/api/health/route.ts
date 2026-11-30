import { after } from "next/server";
import { maybeAutoTick } from "@/lib/service";
import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { transport } from "@/lib/mailer";
import { timers } from "@/lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  after(maybeAutoTick);
  let db = "ok";
  try {
    await sql()`select 1`;
  } catch (e) {
    db = "error: " + String((e as Error)?.message ?? e).slice(0, 120);
  }
  const t = timers();
  return NextResponse.json({
    ok: db === "ok",
    db,
    email_transport: transport(),
    extractor: process.env.GEMINI_API_KEY && process.env.EXTRACTOR !== "heuristic" ? "gemini+keyword-safety-net" : "keyword",
    reminder_after_minutes: t.remind,
    no_response_after_minutes: t.noResp,
  });
}
