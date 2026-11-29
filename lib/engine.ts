/**
 * The negotiation rules. Pure functions, no I/O, no model calls.
 * The model only describes a reply (lib/extract.ts). Every decision about
 * money, escalation and stopping is made here, in code, so it can be tested
 * and can never be talked out of the fee cap.
 */
import type { Extraction, NegotiationState, OutOfScope } from "./types";
import { TERMINAL } from "./types";

export type CreatorEmail =
  | { kind: "agree"; fee: number }        // deal confirmed at fee
  | { kind: "counter_max"; fee: number }  // one counter at the approved max
  | { kind: "polite_no"; fee: number }    // still above max after the counter
  | { kind: "clarify" }                   // ask once what they meant
  | { kind: "holding" };                  // passed to the manager, no yes/no

export interface Decision {
  next: NegotiationState;
  creatorEmail: CreatorEmail | null;
  escalate: { reasons: OutOfScope[]; note: string } | null;
  event: string; // short machine-readable label for the audit log
  explain: string; // one human sentence for the dashboard
}

export function isTerminal(s: NegotiationState): boolean {
  return TERMINAL.includes(s.status);
}

export function decideOnReply(state: NegotiationState, x: Extraction): Decision {
  const s: NegotiationState = { ...state };
  const none = (event: string, explain: string): Decision => ({ next: s, creatorEmail: null, escalate: null, event, explain });

  if (s.suppressed) return none("ignored_suppressed", "Creator opted out earlier; reply ignored, nothing sent.");
  if (isTerminal(s)) return none("ignored_closed", `Invitation already ${s.status}; reply logged, nothing sent.`);

  // 1. Opt-out beats everything: never email again.
  if (x.intent === "opt_out") {
    s.status = "DECLINED";
    s.suppressed = true;
    return none("opt_out", "Creator asked not to be emailed again. Marked DECLINED and suppressed.");
  }

  // 2. Anything the brief does not cover goes to the manager, neither agreed nor refused.
  if (x.out_of_scope.length > 0) {
    s.status = "ESCALATED";
    return {
      next: s,
      creatorEmail: { kind: "holding" },
      escalate: { reasons: x.out_of_scope, note: x.out_of_scope_note },
      event: "escalated",
      explain: `Creator asked for ${x.out_of_scope.join(", ").replace(/_/g, " ")}, which the brief does not cover. Sent to the manager.`,
    };
  }

  if (x.intent === "decline") {
    s.status = "DECLINED";
    return none("declined", "Creator declined.");
  }

  // 3. A fee on the table: either an explicit number, or "yes" to the current offer.
  const fee = x.asked_fee ?? (x.intent === "accept" ? s.offered_fee : null);

  if (fee === null) {
    // "Can you do better?" with no number, or anything we could not read.
    return clarifyOrDecline(s);
  }

  if (fee <= s.max_fee) {
    s.status = "CONFIRMED";
    s.final_fee = fee;
    return {
      next: s,
      creatorEmail: { kind: "agree", fee },
      escalate: null,
      event: "confirmed",
      explain: fee === s.offered_fee
        ? `Creator said yes to ₹${fee}.`
        : `Creator asked for ₹${fee}, within the approved max of ₹${s.max_fee}. Agreed.`,
    };
  }

  // fee > max: one counter at the max, never more.
  if (!s.counter_used) {
    s.counter_used = true;
    s.phase = "counter";
    s.offered_fee = s.max_fee;
    return {
      next: s,
      creatorEmail: { kind: "counter_max", fee: s.max_fee },
      escalate: null,
      event: "countered_at_max",
      explain: `Creator asked for ₹${fee}, above the max of ₹${s.max_fee}. Came back once at ₹${s.max_fee}.`,
    };
  }

  s.status = "DECLINED";
  return {
    next: s,
    creatorEmail: { kind: "polite_no", fee: s.max_fee },
    escalate: null,
    event: "declined_above_max",
    explain: `Creator still wants ₹${fee} after the counter at ₹${s.max_fee}. Polite no sent.`,
  };
}

function clarifyOrDecline(s: NegotiationState): Decision {
  if (!s.clarify_used) {
    s.clarify_used = true;
    s.phase = "clarify";
    return { next: s, creatorEmail: { kind: "clarify" }, escalate: null, event: "clarify", explain: "Reply was unclear. Asked once for clarification." };
  }
  s.status = "DECLINED";
  return { next: s, creatorEmail: null, escalate: null, event: "declined_unclear", explain: "Still unclear after one clarification. Treated as a no." };
}

export interface Timers {
  remindAfterMs: number;
  noResponseAfterMs: number;
}

export type TimerAction = "send_reminder" | "mark_no_response" | null;

/** Silence handling: one reminder, then NO_RESPONSE. `awaitingSince` = time of our last email. */
export function decideOnSilence(s: NegotiationState, awaitingSince: Date, now: Date, t: Timers): TimerAction {
  if (s.status !== "AWAITING_REPLY" || s.suppressed) return null;
  const waited = now.getTime() - awaitingSince.getTime();
  if (!s.reminder_sent) return waited >= t.remindAfterMs ? "send_reminder" : null;
  return waited >= t.noResponseAfterMs ? "mark_no_response" : null;
}

export function initialState(standard_fee: number, max_fee: number): NegotiationState {
  return {
    status: "PENDING_SEND",
    phase: "offer",
    standard_fee,
    max_fee,
    offered_fee: standard_fee,
    final_fee: null,
    counter_used: false,
    clarify_used: false,
    reminder_sent: false,
    suppressed: false,
  };
}

export function summaryLine(inviteId: string, s: { status: string; final_fee: number | null }): string {
  const fee = s.status === "CONFIRMED" && s.final_fee !== null ? String(s.final_fee) : "-";
  return `${inviteId} | ${s.status} | ${fee}`;
}
