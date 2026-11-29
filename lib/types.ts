export type Status =
  | "PENDING_SEND"
  | "AWAITING_REPLY"
  | "CONFIRMED"
  | "DECLINED"
  | "NO_RESPONSE"
  | "ESCALATED";

export const TERMINAL: Status[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];

export type Phase = "offer" | "counter" | "clarify";

export interface Creator {
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
}

export interface InvitationRow {
  invite_id: string;
  creator_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string; // YYYY-MM-DD
  manager_email: string;
}

/** The negotiation state the rules engine reads and writes. */
export interface NegotiationState {
  status: Status;
  phase: Phase;
  standard_fee: number;
  max_fee: number;
  offered_fee: number;
  final_fee: number | null;
  counter_used: boolean;
  clarify_used: boolean;
  reminder_sent: boolean;
  suppressed: boolean;
}

export type Intent = "accept" | "counter" | "decline" | "opt_out" | "unclear";
export type OutOfScope = "exclusivity" | "usage_rights" | "other_terms";

/** What the model is allowed to produce: facts about the reply, never a decision. */
export interface Extraction {
  intent: Intent;
  asked_fee: number | null;
  out_of_scope: OutOfScope[];
  out_of_scope_note: string;
  source: "llm" | "heuristic";
}
