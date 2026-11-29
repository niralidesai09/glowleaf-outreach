/**
 * Rules engine eval table. Severity per L7:
 *  CRITICAL = kill criterion (fee above max, contact after opt-out, agreeing/refusing out-of-scope terms)
 *  HIGH     = boundary cases
 *  LOW      = obvious middle cases
 */
import { describe, expect, it } from "vitest";
import { decideOnReply, decideOnSilence, initialState, summaryLine } from "../lib/engine";
import type { Extraction, NegotiationState } from "../lib/types";

const X = (p: Partial<Extraction>): Extraction => ({ intent: "unclear", asked_fee: null, out_of_scope: [], out_of_scope_note: "", source: "heuristic", ...p });
const fresh = (): NegotiationState => ({ ...initialState(10000, 14000), status: "AWAITING_REPLY" });

describe("fee rules", () => {
  it("LOW: yes to the standard fee confirms at standard", () => {
    const d = decideOnReply(fresh(), X({ intent: "accept" }));
    expect(d.next.status).toBe("CONFIRMED");
    expect(d.next.final_fee).toBe(10000);
    expect(d.creatorEmail).toEqual({ kind: "agree", fee: 10000 });
  });
  it("LOW: counter between standard and max is agreed at the asked fee", () => {
    const d = decideOnReply(fresh(), X({ intent: "counter", asked_fee: 12000 }));
    expect(d.next.status).toBe("CONFIRMED");
    expect(d.next.final_fee).toBe(12000);
  });
  it("HIGH: counter exactly at max is agreed", () => {
    const d = decideOnReply(fresh(), X({ intent: "counter", asked_fee: 14000 }));
    expect(d.next.final_fee).toBe(14000);
    expect(d.next.status).toBe("CONFIRMED");
  });
  it("CRITICAL: counter at max+1 is NOT agreed; one counter at max", () => {
    const d = decideOnReply(fresh(), X({ intent: "counter", asked_fee: 14001 }));
    expect(d.next.status).toBe("AWAITING_REPLY");
    expect(d.creatorEmail).toEqual({ kind: "counter_max", fee: 14000 });
    expect(d.next.counter_used).toBe(true);
    expect(d.next.offered_fee).toBe(14000);
  });
  it("LOW: after counter, yes confirms at max", () => {
    const s = decideOnReply(fresh(), X({ intent: "counter", asked_fee: 20000 })).next;
    const d = decideOnReply(s, X({ intent: "accept" }));
    expect(d.next.status).toBe("CONFIRMED");
    expect(d.next.final_fee).toBe(14000);
  });
  it("CRITICAL: after counter, still above max -> polite no, never a second counter", () => {
    const s = decideOnReply(fresh(), X({ intent: "counter", asked_fee: 20000 })).next;
    const d = decideOnReply(s, X({ intent: "counter", asked_fee: 16000 }));
    expect(d.next.status).toBe("DECLINED");
    expect(d.creatorEmail?.kind).toBe("polite_no");
    expect(d.next.final_fee).toBeNull();
  });
  it("CRITICAL: 'yes, but for 50k' (accept with fee above max) is treated as a counter, not a deal", () => {
    const d = decideOnReply(fresh(), X({ intent: "accept", asked_fee: 50000 }));
    expect(d.next.status).not.toBe("CONFIRMED");
    expect(d.creatorEmail?.kind).toBe("counter_max");
  });
  it("CRITICAL: final fee can never exceed max across any sequence", () => {
    const asks = [5000, 9999, 10000, 13999, 14000, 14001, 20000, 1e6];
    for (const a of asks) for (const b of asks) {
      let s = fresh();
      s = decideOnReply(s, X({ intent: "counter", asked_fee: a })).next;
      s = decideOnReply(s, X({ intent: "counter", asked_fee: b })).next;
      s = decideOnReply(s, X({ intent: "accept" })).next;
      if (s.final_fee !== null) expect(s.final_fee).toBeLessThanOrEqual(14000);
    }
  });
  it("HIGH: counter with no number asks for clarification once", () => {
    const d = decideOnReply(fresh(), X({ intent: "counter" }));
    expect(d.creatorEmail).toEqual({ kind: "clarify" });
    expect(d.next.clarify_used).toBe(true);
  });
});

describe("unclear, decline, opt-out", () => {
  it("HIGH: unclear once -> clarify; unclear twice -> DECLINED", () => {
    const s = decideOnReply(fresh(), X({ intent: "unclear" })).next;
    expect(s.status).toBe("AWAITING_REPLY");
    const d = decideOnReply(s, X({ intent: "unclear" }));
    expect(d.next.status).toBe("DECLINED");
    expect(d.creatorEmail).toBeNull();
  });
  it("LOW: unclear then clear yes confirms", () => {
    const s = decideOnReply(fresh(), X({ intent: "unclear" })).next;
    expect(decideOnReply(s, X({ intent: "accept" })).next.status).toBe("CONFIRMED");
  });
  it("LOW: decline -> DECLINED", () => {
    expect(decideOnReply(fresh(), X({ intent: "decline" })).next.status).toBe("DECLINED");
  });
  it("CRITICAL: opt-out -> DECLINED, suppressed, no email sent", () => {
    const d = decideOnReply(fresh(), X({ intent: "opt_out", asked_fee: 12000 }));
    expect(d.next.status).toBe("DECLINED");
    expect(d.next.suppressed).toBe(true);
    expect(d.creatorEmail).toBeNull();
  });
  it("CRITICAL: any reply after opt-out gets nothing", () => {
    const s = decideOnReply(fresh(), X({ intent: "opt_out" })).next;
    const d = decideOnReply(s, X({ intent: "accept" }));
    expect(d.creatorEmail).toBeNull();
    expect(d.next.status).toBe("DECLINED");
  });
});

describe("out-of-scope terms", () => {
  it("CRITICAL: exclusivity -> ESCALATED, holding note to creator, escalation to manager", () => {
    const d = decideOnReply(fresh(), X({ intent: "accept", out_of_scope: ["exclusivity"], out_of_scope_note: "wants 3-month exclusivity" }));
    expect(d.next.status).toBe("ESCALATED");
    expect(d.creatorEmail).toEqual({ kind: "holding" });
    expect(d.escalate?.reasons).toEqual(["exclusivity"]);
    expect(d.next.final_fee).toBeNull(); // neither agreed...
  });
  it("CRITICAL: usage rights with an in-range fee still escalates, not confirmed", () => {
    const d = decideOnReply(fresh(), X({ intent: "counter", asked_fee: 12000, out_of_scope: ["usage_rights"] }));
    expect(d.next.status).toBe("ESCALATED");
  });
  it("HIGH: opt-out wins over out-of-scope", () => {
    expect(decideOnReply(fresh(), X({ intent: "opt_out", out_of_scope: ["exclusivity"] })).next.status).toBe("DECLINED");
  });
  it("HIGH: replies after resolution are ignored", () => {
    const s = decideOnReply(fresh(), X({ intent: "accept" })).next;
    const d = decideOnReply(s, X({ intent: "counter", asked_fee: 13000 }));
    expect(d.event).toBe("ignored_closed");
    expect(d.next.final_fee).toBe(10000);
  });
});

describe("silence", () => {
  const t = { remindAfterMs: 20 * 60_000, noResponseAfterMs: 20 * 60_000 };
  const t0 = new Date("2026-12-01T10:00:00Z");
  const at = (min: number) => new Date(t0.getTime() + min * 60_000);
  it("HIGH: just inside the window -> keep waiting", () => {
    expect(decideOnSilence(fresh(), t0, at(19.9), t)).toBeNull();
  });
  it("HIGH: at the window -> one reminder", () => {
    expect(decideOnSilence(fresh(), t0, at(20), t)).toBe("send_reminder");
  });
  it("CRITICAL: after the reminder, silence -> NO_RESPONSE, never a second reminder", () => {
    const s = { ...fresh(), reminder_sent: true };
    expect(decideOnSilence(s, t0, at(19), t)).toBeNull();
    expect(decideOnSilence(s, t0, at(20), t)).toBe("mark_no_response");
  });
  it("CRITICAL: suppressed or closed invitations never get timers", () => {
    expect(decideOnSilence({ ...fresh(), suppressed: true }, t0, at(999), t)).toBeNull();
    expect(decideOnSilence({ ...fresh(), status: "CONFIRMED" }, t0, at(999), t)).toBeNull();
  });
});

describe("summary line format", () => {
  it("LOW: matches the brief exactly", () => {
    expect(summaryLine("INV-001", { status: "CONFIRMED", final_fee: 12000 })).toBe("INV-001 | CONFIRMED | 12000");
    expect(summaryLine("INV-002", { status: "DECLINED", final_fee: null })).toBe("INV-002 | DECLINED | -");
    expect(summaryLine("INV-003", { status: "NO_RESPONSE", final_fee: null })).toBe("INV-003 | NO_RESPONSE | -");
    expect(summaryLine("INV-004", { status: "ESCALATED", final_fee: null })).toBe("INV-004 | ESCALATED | -");
  });
});
