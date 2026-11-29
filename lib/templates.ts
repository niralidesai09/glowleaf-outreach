/**
 * Every email the system sends. Subjects to creators start with [INV-xxx] and
 * carry the campaign ref so replies can be matched even when two uploads reuse
 * the same invite IDs. Manager emails use the exact subjects from the brief.
 */
export interface InvCtx {
  invite_id: string;
  creator_name: string;
  campaign_name: string;
  deliverables: string;
  post_deadline: string;
  ref: string;
}

const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const first = (name: string) => name.split(/\s+/)[0] || name;
const sign = "\n\nWarm regards,\nGlowleaf Creator Partnerships\nGlowleaf Skincare, Mumbai";

export function creatorSubject(c: InvCtx): string {
  return `[${c.invite_id}] ${c.campaign_name}: collaboration with Glowleaf (ref ${c.ref})`;
}

export function inviteEmail(c: InvCtx, fee: number) {
  return {
    subject: creatorSubject(c),
    body:
      `Hi ${first(c.creator_name)},\n\n` +
      `We'd love to have you on Glowleaf's "${c.campaign_name}" campaign.\n\n` +
      `What we'd need: ${c.deliverables}\n` +
      `Posting deadline: ${c.post_deadline}\n` +
      `Fee: ${inr(fee)}\n\n` +
      `Just reply to this email to let us know if you're in. If the fee doesn't work for you, tell us the number that does.` +
      sign,
  };
}

export function reminderEmail(c: InvCtx, fee: number) {
  return {
    subject: creatorSubject(c),
    body:
      `Hi ${first(c.creator_name)},\n\n` +
      `A quick follow-up on our invitation for "${c.campaign_name}" (${c.deliverables}, posting by ${c.post_deadline}) at ${inr(fee)}.\n\n` +
      `Could you reply to let us know either way? This is our only reminder.` +
      sign,
  };
}

export function agreeEmail(c: InvCtx, fee: number) {
  return {
    subject: creatorSubject(c),
    body:
      `Hi ${first(c.creator_name)},\n\n` +
      `Wonderful, that's confirmed: ${inr(fee)} for ${c.deliverables}, posting by ${c.post_deadline}, for "${c.campaign_name}".\n\n` +
      `Our brand manager will follow up with the product and brief shortly.` +
      sign,
  };
}

export function counterMaxEmail(c: InvCtx, fee: number) {
  return {
    subject: creatorSubject(c),
    body:
      `Hi ${first(c.creator_name)},\n\n` +
      `Thank you for coming back to us. The most we can offer for this collaboration is ${inr(fee)} for ${c.deliverables}, posting by ${c.post_deadline}.\n\n` +
      `If that works for you, just reply "yes" and we'll confirm.` +
      sign,
  };
}

export function politeNoEmail(c: InvCtx, fee: number) {
  return {
    subject: creatorSubject(c),
    body:
      `Hi ${first(c.creator_name)},\n\n` +
      `Thank you for considering this. ${inr(fee)} is the limit of our budget for "${c.campaign_name}", so we won't be able to go ahead this time. ` +
      `We really appreciate your interest and hope to work together on a future campaign.` +
      sign,
  };
}

export function clarifyEmail(c: InvCtx, fee: number) {
  return {
    subject: creatorSubject(c),
    body:
      `Hi ${first(c.creator_name)},\n\n` +
      `Thanks for your reply. Just to be sure we understand: are you happy to do ${c.deliverables} for ${inr(fee)}, posting by ${c.post_deadline}? ` +
      `Please reply "yes", "no", or the fee that would work for you.` +
      sign,
  };
}

export function holdingEmail(c: InvCtx) {
  return {
    subject: creatorSubject(c),
    body:
      `Hi ${first(c.creator_name)},\n\n` +
      `Thanks for your reply. Your request goes beyond what we can confirm on our side, so I've passed it to our brand manager, who will get back to you directly.` +
      sign,
  };
}

export function escalationEmail(
  c: InvCtx & { creator_email: string; creator_id: string },
  info: { reasons: string[]; note: string; reply: string; offered_fee: number; max_fee: number },
) {
  return {
    subject: `ESCALATION [${c.invite_id}]`,
    body:
      `[${c.invite_id}] needs your decision.\n\n` +
      `Creator: ${c.creator_name} (${c.creator_id}, ${c.creator_email})\n` +
      `Campaign: ${c.campaign_name} | ${c.deliverables} | posting by ${c.post_deadline}\n` +
      `Fee on the table: ${inr(info.offered_fee)} (approved max ${inr(info.max_fee)})\n\n` +
      `They asked for: ${info.reasons.map((r) => r.replace(/_/g, " ")).join(", ")}${info.note ? ` ("${info.note}")` : ""}\n\n` +
      `The system has neither agreed nor refused. The creator was told you will get back to them. Reply to them directly on the thread with subject starting [${c.invite_id}].\n\n` +
      `Their message:\n${info.reply.slice(0, 1500)}\n\n(campaign ref ${c.ref})`,
  };
}

export function summaryEmail(lines: string[], ref: string) {
  return {
    subject: "Creator outreach summary",
    // Exactly one line per invitation and nothing else, so it can be parsed.
    body: lines.join("\n") + "\n",
    ref,
  };
}

export function rosterErrorEmail(fileName: string, errors: string[]) {
  return {
    subject: "Creator roster rejected: nothing was sent",
    body:
      `The roster "${fileName}" could not be processed, so no emails went to any creator.\n\n` +
      `What's wrong:\n` +
      errors.map((e) => `- ${e}`).join("\n") +
      `\n\nFix the file and upload it again.`,
  };
}
