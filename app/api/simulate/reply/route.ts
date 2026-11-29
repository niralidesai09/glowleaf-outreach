import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { creatorSubject } from "@/lib/templates";
import { handleInbound, withLock } from "@/lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Simulated creator reply, for demos and tests without a real inbox.
 * Body: { invite_id, text, campaign_id? | ref?, from? }
 * Goes through exactly the same matching, extraction and rules as a real email.
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON: { invite_id, text, campaign_id? }" }, { status: 400 });
  }
  const inviteId = String(body.invite_id ?? "").trim().toUpperCase();
  const text = String(body.text ?? "").trim();
  if (!inviteId || !text) return NextResponse.json({ ok: false, error: "invite_id and text are required." }, { status: 400 });

  try {
    const db = sql();
    const rawId = body.campaign_id ? String(body.campaign_id) : "";
    const campaignId = /^[0-9a-f-]{36}$/i.test(rawId) ? rawId : null;
    const ref = body.ref ? String(body.ref).toUpperCase() : null;
    const rows = await db`
      select i.*, c.ref from gl_invitations i join gl_campaigns c on c.id = i.campaign_id
      where upper(i.invite_id) = ${inviteId}
        and (${campaignId}::uuid is null or i.campaign_id = ${campaignId}::uuid)
        and (${ref}::text is null or c.ref = ${ref}::text)
      order by (i.status = 'AWAITING_REPLY') desc, c.created_at desc limit 1`;
    const inv = rows[0];
    if (!inv) return NextResponse.json({ ok: false, error: `No invitation ${inviteId} found.` }, { status: 404 });

    const [lastOut] = await db`select message_id from gl_messages where invitation_id = ${inv.id} and direction = 'out' order by created_at desc limit 1`;
    const subject = "Re: " + creatorSubject({ invite_id: inv.invite_id, creator_name: inv.creator_name, campaign_name: inv.campaign_name, deliverables: inv.deliverables, post_deadline: inv.post_deadline, ref: inv.ref });
    const res = await withLock(
      () => handleInbound({
        from: String(body.from ?? inv.creator_email),
        subject,
        text,
        messageId: `<sim-in-${crypto.randomUUID()}@glowleaf.sim>`,
        inReplyTo: lastOut?.message_id ?? null,
        transport: "sim",
      }),
      25_000,
    );
    if (!res) return NextResponse.json({ ok: false, error: "System busy, try again in a few seconds." }, { status: 503 });
    return NextResponse.json({ ok: true, ...res });
  } catch (e) {
    console.error("simulate reply failed", e);
    return NextResponse.json({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 300) }, { status: 500 });
  }
}
