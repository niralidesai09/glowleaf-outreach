/**
 * Orchestration: database + mail + the rules engine. Every state change goes
 * through here and is written to gl_events so a run can be replayed.
 */
import { sql } from "./db";
import { parseRoster } from "./roster";
import { decideOnReply, decideOnSilence, initialState, summaryLine, type Decision } from "./engine";
import { extract } from "./extract";
import { fromAddress, newText, readInbox, sendMail, transport, type InMail } from "./mailer";
import * as T from "./templates";
import type { NegotiationState, Status } from "./types";
import { TERMINAL } from "./types";

// ---------- config ----------

export function timers() {
  const remind = Number(process.env.REMIND_AFTER_MINUTES || 20);
  const noResp = Number(process.env.NO_RESPONSE_AFTER_MINUTES || 20);
  return { remindAfterMs: remind * 60_000, noResponseAfterMs: noResp * 60_000, remind, noResp };
}

// ---------- types ----------

export interface InvRow {
  id: string;
  campaign_id: string;
  invite_id: string;
  creator_id: string;
  creator_name: string;
  creator_email: string;
  niche: string | null;
  campaign_name: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  standard_fee: number;
  max_fee: number;
  status: Status;
  phase: NegotiationState["phase"];
  offered_fee: number;
  final_fee: number | null;
  counter_used: boolean;
  clarify_used: boolean;
  reminder_sent: boolean;
  suppressed: boolean;
  send_attempts: number;
  awaiting_since: Date | null;
  note: string | null;
  escalation_reason: string | null;
  updated_at: Date;
}

const stateOf = (r: InvRow): NegotiationState => ({
  status: r.status, phase: r.phase, standard_fee: r.standard_fee, max_fee: r.max_fee,
  offered_fee: r.offered_fee, final_fee: r.final_fee, counter_used: r.counter_used,
  clarify_used: r.clarify_used, reminder_sent: r.reminder_sent, suppressed: r.suppressed,
});

async function refOf(campaignId: string): Promise<string> {
  const [c] = await sql()`select ref from gl_campaigns where id = ${campaignId}`;
  return c?.ref ?? "";
}

function ctx(r: InvRow, ref: string): T.InvCtx {
  return { invite_id: r.invite_id, creator_name: r.creator_name, campaign_name: r.campaign_name, deliverables: r.deliverables, post_deadline: r.post_deadline, ref };
}

async function event(campaignId: string | null, invitationId: string | null, type: string, detail = "") {
  await sql()`insert into gl_events (campaign_id, invitation_id, type, detail) values (${campaignId}, ${invitationId}, ${type}, ${detail})`;
}

async function saveState(id: string, s: NegotiationState, extra: { awaiting_since?: Date | null; note?: string | null; escalation_reason?: string | null } = {}) {
  await sql()`
    update gl_invitations set
      status = ${s.status}, phase = ${s.phase}, offered_fee = ${s.offered_fee}, final_fee = ${s.final_fee},
      counter_used = ${s.counter_used}, clarify_used = ${s.clarify_used}, reminder_sent = ${s.reminder_sent},
      suppressed = ${s.suppressed},
      awaiting_since = case when ${extra.awaiting_since !== undefined} then ${extra.awaiting_since ?? null}::timestamptz else awaiting_since end,
      note = case when ${extra.note !== undefined} then ${extra.note ?? null}::text else note end,
      escalation_reason = case when ${extra.escalation_reason !== undefined} then ${extra.escalation_reason ?? null}::text else escalation_reason end,
      updated_at = now()
    where id = ${id}`;
}

/** Last outbound Message-ID on this invitation, so our emails thread in the creator's inbox. */
async function lastOutId(invId: string): Promise<string | null> {
  const [m] = await sql()`select message_id from gl_messages where invitation_id = ${invId} and direction = 'out' and to_email is not null order by created_at desc limit 1`;
  return m?.message_id ?? null;
}

/** Retry table for send_email: transient -> 3 tries with backoff (1s, 2s), then the caller decides. */
async function deliver(opts: { campaignId: string | null; invitationId: string | null; kind: string; to: string; subject: string; body: string; inReplyTo?: string | null }) {
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      if (i) await new Promise((r) => setTimeout(r, 1000 * 2 ** (i - 1) + Math.random() * 250));
      const { messageId, transport: t } = await sendMail({ to: opts.to, subject: opts.subject, body: opts.body, inReplyTo: opts.inReplyTo });
      await sql()`
        insert into gl_messages (campaign_id, invitation_id, direction, kind, to_email, from_email, subject, body, message_id, transport)
        values (${opts.campaignId}, ${opts.invitationId}, 'out', ${opts.kind}, ${opts.to}, ${fromAddress()}, ${opts.subject}, ${opts.body}, ${messageId}, ${t})`;
      return true;
    } catch (e) {
      lastErr = e;
    }
  }
  await event(opts.campaignId, opts.invitationId, "send_failed", `${opts.kind} to ${opts.to}: ${String((lastErr as Error)?.message ?? lastErr).slice(0, 200)}`);
  return false;
}

// ---------- upload ----------

export interface UploadResult {
  ok: boolean;
  status: number;
  campaign_id?: string;
  ref?: string;
  errors?: string[];
  warnings?: string[];
  manager_notified?: string[];
  invitations?: { invite_id: string; creator_id: string; creator_email: string; status: Status; offered_fee: number }[];
  transport: string;
}

function makeRef() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "GL-";
  for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

export async function createCampaign(fileName: string, buf: ArrayBuffer | Uint8Array): Promise<UploadResult> {
  const r = parseRoster(buf);
  const db = sql();

  if (!r.ok) {
    // Nothing goes to any creator. The manager is told exactly what is wrong.
    const mail = T.rosterErrorEmail(fileName, r.errors);
    const notified: string[] = [];
    for (const m of r.managerEmails) {
      if (await deliver({ campaignId: null, invitationId: null, kind: "roster_error", to: m, subject: mail.subject, body: mail.body })) notified.push(m);
    }
    await db`insert into gl_rejections (file_name, errors, notified) values (${fileName}, ${db.array(r.errors)}, ${db.array(notified)})`;
    return { ok: false, status: 422, errors: r.errors, warnings: r.warnings, manager_notified: notified, transport: transport() };
  }

  const ref = makeRef();
  const managers = [...new Set(r.invitations.map((i) => i.manager_email))];
  const [camp] = await db`
    insert into gl_campaigns (ref, file_name, manager_emails, warnings)
    values (${ref}, ${fileName}, ${db.array(managers)}, ${db.array(r.warnings)}) returning id`;
  const creators = new Map(r.creators.map((c) => [c.creator_id.toUpperCase(), c]));
  const suppressed = new Set(
    (await db`select email from gl_suppressions where email = any(${db.array(r.creators.map((c) => c.email))})`).map((x) => x.email as string),
  );

  for (const inv of r.invitations) {
    const c = creators.get(inv.creator_id.toUpperCase())!;
    const s = initialState(c.standard_fee, c.max_fee);
    const isSup = suppressed.has(c.email);
    if (isSup) { s.status = "DECLINED"; s.suppressed = true; }
    await db`
      insert into gl_invitations (campaign_id, invite_id, creator_id, creator_name, creator_email, niche, campaign_name, deliverables,
        post_deadline, manager_email, standard_fee, max_fee, status, phase, offered_fee, suppressed, note)
      values (${camp.id}, ${inv.invite_id}, ${c.creator_id}, ${c.name}, ${c.email}, ${c.niche}, ${inv.campaign}, ${inv.deliverables},
        ${inv.post_deadline}, ${inv.manager_email}, ${c.standard_fee}, ${c.max_fee}, ${s.status}, ${s.phase}, ${s.offered_fee},
        ${s.suppressed}, ${isSup ? "Creator opted out of emails earlier; not contacted." : null})`;
  }
  await event(camp.id, null, "uploaded", `${fileName}: ${r.invitations.length} invitations, transport ${transport()}`);

  await sendPendingInvites(camp.id);
  await maybeSendSummary(camp.id);

  const invs = await db<InvRow[]>`select * from gl_invitations where campaign_id = ${camp.id} order by invite_id`;
  return {
    ok: true, status: 201, campaign_id: camp.id, ref, warnings: r.warnings, transport: transport(),
    invitations: invs.map((i) => ({ invite_id: i.invite_id, creator_id: i.creator_id, creator_email: i.creator_email, status: i.status, offered_fee: i.offered_fee })),
  };
}

async function sendPendingInvites(campaignId?: string) {
  const db = sql();
  const rows = campaignId
    ? await db<InvRow[]>`select * from gl_invitations where campaign_id = ${campaignId} and status = 'PENDING_SEND' order by invite_id`
    : await db<InvRow[]>`select * from gl_invitations where status = 'PENDING_SEND' order by invite_id limit 50`;
  const refs = new Map<string, string>();
  // Small concurrency so 15 invites go out in seconds without tripping Gmail's limits.
  const queue = [...rows];
  const worker = async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      if (!refs.has(r.campaign_id)) refs.set(r.campaign_id, await refOf(r.campaign_id));
      const mail = T.inviteEmail(ctx(r, refs.get(r.campaign_id)!), r.standard_fee);
      const ok = await deliver({ campaignId: r.campaign_id, invitationId: r.id, kind: "invite", to: r.creator_email, ...mail });
      if (ok) {
        await db`update gl_invitations set status = 'AWAITING_REPLY', awaiting_since = now(), send_attempts = send_attempts + 1, updated_at = now() where id = ${r.id}`;
        await event(r.campaign_id, r.id, "invited", `Offered ₹${r.standard_fee}`);
      } else {
        const [u] = await db`update gl_invitations set send_attempts = send_attempts + 1, updated_at = now() where id = ${r.id} returning send_attempts`;
        // Retry table: invite is transient up to 3 rounds; after that nobody can substitute -> account for it.
        if (u.send_attempts >= 3) {
          await db`update gl_invitations set status = 'NO_RESPONSE', note = 'Invitation email could not be delivered after 3 attempts.', updated_at = now() where id = ${r.id}`;
          await event(r.campaign_id, r.id, "no_response", "Invite undeliverable after 3 attempts");
        }
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

// ---------- inbound ----------

const INV_RE = /\[([A-Za-z0-9_.-]+)\]/;
const REF_RE = /\bref\s+(GL-[A-Z0-9]{5})\b/i;
const BOUNCE_FROM = /(mailer-daemon|postmaster)@/i;
const BOUNCE_SUBJ = /(delivery status notification|undeliver|returned mail|delivery (has )?failed|failure notice|address not found)/i;

async function matchInvitation(m: { from: string; subject: string; inReplyTo?: string | null; references?: string[]; text?: string }): Promise<{ inv: InvRow | null; how: string }> {
  const db = sql();
  const ids = [m.inReplyTo, ...(m.references || [])].filter(Boolean) as string[];
  if (ids.length) {
    const [hit] = await db<InvRow[]>`
      select i.* from gl_messages g join gl_invitations i on i.id = g.invitation_id
      where g.direction = 'out' and g.message_id = any(${db.array(ids)}) order by g.created_at desc limit 1`;
    if (hit) return { inv: hit, how: "thread" };
  }
  const hay = `${m.subject}\n${m.text?.slice(0, 5000) ?? ""}`;
  const inviteId = m.subject.match(INV_RE)?.[1]?.toUpperCase() ?? hay.match(INV_RE)?.[1]?.toUpperCase();
  const ref = hay.match(REF_RE)?.[1]?.toUpperCase();
  if (inviteId && ref) {
    const [hit] = await db<InvRow[]>`
      select i.* from gl_invitations i join gl_campaigns c on c.id = i.campaign_id
      where c.ref = ${ref} and upper(i.invite_id) = ${inviteId} limit 1`;
    if (hit) return { inv: hit, how: "ref" };
  }
  if (inviteId) {
    const [hit] = await db<InvRow[]>`
      select * from gl_invitations where upper(invite_id) = ${inviteId} and lower(creator_email) = ${m.from}
      order by (status = 'AWAITING_REPLY') desc, updated_at desc limit 1`;
    if (hit) return { inv: hit, how: "invite+sender" };
  }
  // Last resort: the sender has exactly one open negotiation.
  const open = await db<InvRow[]>`select * from gl_invitations where lower(creator_email) = ${m.from} and status = 'AWAITING_REPLY' order by updated_at desc limit 2`;
  if (open.length === 1) return { inv: open[0], how: "sender" };
  return { inv: null, how: "none" };
}

export interface InboundInput {
  from: string;
  subject: string;
  text: string;
  messageId?: string | null;
  inReplyTo?: string | null;
  references?: string[];
  transport: "gmail" | "sim";
}

export interface InboundResult {
  matched: boolean;
  invite_id?: string;
  campaign_id?: string;
  status?: Status;
  decision?: string;
  explain?: string;
  extraction?: unknown;
  duplicate?: boolean;
}

export async function handleInbound(m: InboundInput): Promise<InboundResult> {
  const db = sql();
  const from = m.from.toLowerCase().trim();
  if (from === fromAddress()) return { matched: false, decision: "own_message" };

  const isBounce = BOUNCE_FROM.test(from) || BOUNCE_SUBJ.test(m.subject);
  const { inv, how } = await matchInvitation({ ...m, from });
  if (!inv) {
    await event(null, null, isBounce ? "bounce_unmatched" : "unmatched_inbound", `Unmatched message from ${from}; left alone.`);
    return { matched: false, decision: "unmatched" };
  }

  // Store first; the unique message_id index makes re-reads idempotent.
  const msgId = m.messageId || null;
  const ins = await db`
    insert into gl_messages (campaign_id, invitation_id, direction, kind, to_email, from_email, subject, body, message_id, transport)
    values (${inv.campaign_id}, ${inv.id}, 'in', ${isBounce ? "bounce" : "reply"}, ${fromAddress()}, ${from}, ${m.subject}, ${m.text.slice(0, 20000)}, ${msgId}, ${m.transport})
    on conflict do nothing returning id`;
  if (!ins.length) return { matched: true, duplicate: true, invite_id: inv.invite_id, campaign_id: inv.campaign_id, status: inv.status };
  const inMsgId = ins[0].id as string;

  if (isBounce) {
    if (inv.status === "AWAITING_REPLY" && !(await hasCreatorReply(inv.id))) {
      await db`update gl_invitations set status = 'NO_RESPONSE', note = 'Email bounced: address could not receive mail.', updated_at = now() where id = ${inv.id}`;
      await event(inv.campaign_id, inv.id, "bounced", "Marked NO_RESPONSE");
      await maybeSendSummary(inv.campaign_id);
      return { matched: true, invite_id: inv.invite_id, campaign_id: inv.campaign_id, status: "NO_RESPONSE", decision: "bounced" };
    }
    return { matched: true, invite_id: inv.invite_id, campaign_id: inv.campaign_id, status: inv.status, decision: "bounce_ignored" };
  }

  if (from === inv.manager_email.toLowerCase() && from !== inv.creator_email.toLowerCase()) {
    await event(inv.campaign_id, inv.id, "manager_reply", "Manager wrote on the thread; no automated action.");
    return { matched: true, invite_id: inv.invite_id, campaign_id: inv.campaign_id, status: inv.status, decision: "manager_reply" };
  }
  if (from !== inv.creator_email.toLowerCase() && how !== "thread") {
    await event(inv.campaign_id, inv.id, "foreign_sender", `Reply from ${from}, not ${inv.creator_email}; ignored.`);
    return { matched: true, invite_id: inv.invite_id, campaign_id: inv.campaign_id, status: inv.status, decision: "foreign_sender_ignored" };
  }

  const state = stateOf(inv);
  const words = newText(m.text) || m.text.trim();
  if (state.suppressed || TERMINAL.includes(state.status) || state.status === "PENDING_SEND") {
    const d = decideOnReply(state, { intent: "unclear", asked_fee: null, out_of_scope: [], out_of_scope_note: "", source: "heuristic" });
    await event(inv.campaign_id, inv.id, d.event, d.explain);
    return { matched: true, invite_id: inv.invite_id, campaign_id: inv.campaign_id, status: inv.status, decision: d.event, explain: d.explain };
  }

  const x = await extract(words, { offered_fee: inv.offered_fee, deliverables: inv.deliverables, phase: inv.phase });
  await db`update gl_messages set extraction = ${db.json(x as never)} where id = ${inMsgId}`;
  const d = decideOnReply(state, x);
  await apply(inv, d, words);
  return { matched: true, invite_id: inv.invite_id, campaign_id: inv.campaign_id, status: d.next.status, decision: d.event, explain: d.explain, extraction: x };
}

async function hasCreatorReply(invId: string) {
  const [r] = await sql()`select 1 from gl_messages where invitation_id = ${invId} and direction = 'in' and kind = 'reply' limit 1`;
  return !!r;
}

async function apply(inv: InvRow, d: Decision, replyText: string) {
  const db = sql();
  const ref = await refOf(inv.campaign_id);
  const c = ctx(inv, ref);
  const awaiting = d.next.status === "AWAITING_REPLY";
  await saveState(inv.id, d.next, {
    awaiting_since: awaiting ? new Date() : null,
    note: d.explain,
    escalation_reason: d.escalate ? `${d.escalate.reasons.join(", ")}${d.escalate.note ? `: ${d.escalate.note}` : ""}` : undefined,
  });
  if (d.next.suppressed && d.next.status === "DECLINED") {
    await db`insert into gl_suppressions (email, reason) values (${inv.creator_email.toLowerCase()}, ${`Opted out on ${inv.invite_id}`}) on conflict do nothing`;
  }
  await event(inv.campaign_id, inv.id, d.event, d.explain);

  const ce = d.creatorEmail;
  if (ce) {
    const mail =
      ce.kind === "agree" ? T.agreeEmail(c, ce.fee)
      : ce.kind === "counter_max" ? T.counterMaxEmail(c, ce.fee)
      : ce.kind === "polite_no" ? T.politeNoEmail(c, ce.fee)
      : ce.kind === "clarify" ? T.clarifyEmail(c, d.next.offered_fee)
      : T.holdingEmail(c);
    await deliver({ campaignId: inv.campaign_id, invitationId: inv.id, kind: ce.kind, to: inv.creator_email, ...mail, inReplyTo: await lastOutId(inv.id) });
  }
  if (d.escalate) await sendEscalation(inv, ref, d.escalate, replyText, d.next.offered_fee);
  await maybeSendSummary(inv.campaign_id);
}

async function sendEscalation(inv: InvRow, ref: string, esc: { reasons: string[]; note: string }, reply: string, offered: number) {
  const mail = T.escalationEmail(
    { ...ctx(inv, ref), creator_email: inv.creator_email, creator_id: inv.creator_id },
    { reasons: esc.reasons, note: esc.note, reply, offered_fee: offered, max_fee: inv.max_fee },
  );
  return deliver({ campaignId: inv.campaign_id, invitationId: inv.id, kind: "escalation", to: inv.manager_email, subject: mail.subject, body: mail.body });
}

// ---------- summary ----------

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

export async function maybeSendSummary(campaignId: string) {
  const db = sql();
  const [camp] = await db`select * from gl_campaigns where id = ${campaignId}`;
  if (!camp || camp.summary_sent_at) return false;
  const invs = await db<InvRow[]>`select * from gl_invitations where campaign_id = ${campaignId}`;
  if (!invs.length || invs.some((i) => !TERMINAL.includes(i.status))) return false;

  // Escalations must have reached the manager before the summary goes out.
  const esc = await db`select distinct invitation_id from gl_messages where campaign_id = ${campaignId} and kind = 'escalation' and direction = 'out'`;
  const escSent = new Set(esc.map((e) => e.invitation_id));
  if (invs.some((i) => i.status === "ESCALATED" && !escSent.has(i.id))) return false;

  // Claim the summary atomically so two workers can never both send it.
  const claimed = await db`update gl_campaigns set summary_sent_at = now(), status = 'done' where id = ${campaignId} and summary_sent_at is null returning id`;
  if (!claimed.length) return false;

  const byManager = new Map<string, InvRow[]>();
  for (const i of invs) byManager.set(i.manager_email, [...(byManager.get(i.manager_email) || []), i]);
  let allOk = true;
  for (const [mgr, list] of byManager) {
    const lines = list.sort((a, b) => natural(a.invite_id, b.invite_id)).map((i) => summaryLine(i.invite_id, i));
    const mail = T.summaryEmail(lines, camp.ref);
    const ok = await deliver({ campaignId, invitationId: null, kind: "summary", to: mgr, subject: mail.subject, body: mail.body });
    allOk &&= ok;
  }
  if (!allOk) {
    await db`update gl_campaigns set summary_sent_at = null, status = 'active' where id = ${campaignId}`; // retry next tick
    return false;
  }
  await event(campaignId, null, "summary_sent", `To ${[...byManager.keys()].join(", ")}`);
  return true;
}

// ---------- tick (the scheduler entry point) ----------

async function withLock<R>(fn: () => Promise<R>, waitMs = 0): Promise<R | null> {
  const db = sql();
  const start = Date.now();
  for (;;) {
    const got = await db`update gl_lock set locked_until = now() + interval '55 seconds' where name = 'tick' and locked_until < now() returning name`;
    if (got.length) break;
    if (Date.now() - start >= waitMs) return null;
    await new Promise((r) => setTimeout(r, 400));
  }
  try {
    return await fn();
  } finally {
    await db`update gl_lock set locked_until = 'epoch' where name = 'tick'`;
  }
}

export { withLock };

export async function tick(waitMs = 0) {
  const res = await withLock(async () => {
    const out = { inbox: { read: 0, failed: 0 }, reminders: 0, no_response: 0, invites_retried: 0, escalations_resent: 0, summaries: 0 };
    const db = sql();

    // 1. Read replies.
    try {
      const open = await db<{ creator_email: string }[]>`select distinct creator_email from gl_invitations where status = 'AWAITING_REPLY'`;
      out.inbox = await readInbox(async (m: InMail) => {
        await handleInbound({ from: m.from, subject: m.subject, text: m.text, messageId: m.messageId, inReplyTo: m.inReplyTo, references: m.references, transport: "gmail" });
      }, { senders: open.map((r) => r.creator_email) });
    } catch (e) {
      await event(null, null, "inbox_error", String((e as Error)?.message ?? e).slice(0, 200));
    }

    // 2. Invites that failed to send earlier.
    const [{ n }] = await db`select count(*)::int as n from gl_invitations where status = 'PENDING_SEND'`;
    if (n > 0) { await sendPendingInvites(); out.invites_retried = n; }

    // 3. Silence: one reminder, then NO_RESPONSE.
    const t = timers();
    const waiting = await db<InvRow[]>`select * from gl_invitations where status = 'AWAITING_REPLY' and awaiting_since is not null`;
    const now = new Date();
    for (const inv of waiting) {
      const action = decideOnSilence(stateOf(inv), new Date(inv.awaiting_since!), now, t);
      if (action === "send_reminder") {
        const mail = T.reminderEmail(ctx(inv, await refOf(inv.campaign_id)), inv.offered_fee);
        const ok = await deliver({ campaignId: inv.campaign_id, invitationId: inv.id, kind: "reminder", to: inv.creator_email, ...mail, inReplyTo: await lastOutId(inv.id) });
        if (ok) {
          await db`update gl_invitations set reminder_sent = true, awaiting_since = now(), note = 'No reply yet. Sent the one reminder.', updated_at = now() where id = ${inv.id}`;
          await event(inv.campaign_id, inv.id, "reminder_sent", `After ${t.remind} min of silence`);
          out.reminders++;
        }
      } else if (action === "mark_no_response") {
        await db`update gl_invitations set status = 'NO_RESPONSE', note = 'No reply after the reminder. Not contacted again.', updated_at = now() where id = ${inv.id} and status = 'AWAITING_REPLY'`;
        await event(inv.campaign_id, inv.id, "no_response", `No reply ${t.noResp} min after reminder`);
        out.no_response++;
      }
    }

    // 4. Escalations whose manager email failed earlier.
    const missing = await db<InvRow[]>`
      select i.* from gl_invitations i where i.status = 'ESCALATED'
      and not exists (select 1 from gl_messages g where g.invitation_id = i.id and g.kind = 'escalation' and g.direction = 'out')`;
    for (const inv of missing) {
      const [last] = await db`select body from gl_messages where invitation_id = ${inv.id} and direction = 'in' order by created_at desc limit 1`;
      const reasons = (inv.escalation_reason || "other_terms").split(":")[0].split(",").map((s) => s.trim());
      if (await sendEscalation(inv, await refOf(inv.campaign_id), { reasons, note: "" }, last?.body ?? "", inv.offered_fee)) out.escalations_resent++;
    }

    // 5. Summaries for finished campaigns.
    const open = await db`select id from gl_campaigns where summary_sent_at is null and status = 'active'`;
    for (const c of open) if (await maybeSendSummary(c.id)) out.summaries++;

    return out;
  }, waitMs);
  return res ?? { skipped: "another tick is running" };
}

/**
 * Backup scheduler: any page view or API read also runs the scheduler in the background,
 * at most once a minute across all servers (the 'auto' row is a shared rate limit).
 * The background job and the open dashboard remain the main triggers.
 */
export async function maybeAutoTick() {
  try {
    const got = await sql()`
      insert into gl_lock (name, locked_until) values ('auto', now() + interval '60 seconds')
      on conflict (name) do update set locked_until = excluded.locked_until where gl_lock.locked_until < now()
      returning name`;
    if (got.length) await tick();
  } catch (e) {
    console.error("auto tick failed", (e as Error)?.message);
  }
}

// ---------- read models for the UI / API ----------

export async function getCampaign(id: string) {
  const db = sql();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [camp] = await db`select * from gl_campaigns where id = ${id}`;
  if (!camp) return null;
  const invitations = await db<InvRow[]>`select * from gl_invitations where campaign_id = ${id}`;
  invitations.sort((a, b) => natural(a.invite_id, b.invite_id));
  const messages = await db`select id, invitation_id, direction, kind, to_email, from_email, subject, body, transport, extraction, created_at from gl_messages where campaign_id = ${id} order by created_at`;
  const events = await db`select invitation_id, type, detail, created_at from gl_events where campaign_id = ${id} order by created_at`;
  const summary = invitations.map((i) => summaryLine(i.invite_id, i));
  return { campaign: camp, invitations, messages, events, summary, done: invitations.every((i) => TERMINAL.includes(i.status)) };
}

export async function listCampaigns() {
  return sql()`
    select c.id, c.ref, c.file_name, c.status, c.created_at, c.summary_sent_at,
      count(i.*)::int as total,
      count(i.*) filter (where i.status in ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED'))::int as resolved,
      count(i.*) filter (where i.status = 'CONFIRMED')::int as confirmed,
      count(i.*) filter (where i.status = 'ESCALATED')::int as escalated,
      count(i.*) filter (where i.status = 'DECLINED')::int as declined,
      count(i.*) filter (where i.status = 'NO_RESPONSE')::int as no_response,
      max(i.campaign_name) as campaign_name
    from gl_campaigns c left join gl_invitations i on i.campaign_id = c.id
    group by c.id order by c.created_at desc limit 50`;
}

export async function listRejections() {
  return sql()`select id, file_name, errors, notified, created_at from gl_rejections order by created_at desc limit 10`;
}
