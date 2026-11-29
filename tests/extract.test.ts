import { describe, expect, it } from "vitest";
import { heuristicExtract, parseMoney } from "../lib/extract";
import { newText } from "../lib/mailer";

describe("keyword reader (fallback when the model is down)", () => {
  const cases: [string, string, number | null, string[]][] = [
    ["Yes, happy to do it!", "accept", null, []],
    ["Sounds good, count me in", "accept", null, []],
    ["I'd need 12,000 for this", "counter", 12000, []],
    ["Can we do 15k instead?", "counter", 15000, []],
    ["Not interested, thanks", "decline", null, []],
    ["Please stop emailing me", "opt_out", null, []],
    ["Unsubscribe", "opt_out", null, []],
    ["I'm in, but I need 3 months exclusivity", "accept", null, ["exclusivity"]],
    ["Fine, but you can't use my content in your ads", "accept", null, ["usage_rights"]],
    ["hmm let me think about it", "unclear", null, []],
    ["I have 250k followers and need ₹20,000", "counter", 20000, []],
  ];
  for (const [text, intent, fee, oos] of cases) {
    it(`"${text}"`, () => {
      const x = heuristicExtract(text);
      expect(x.intent).toBe(intent);
      expect(x.asked_fee).toBe(fee);
      expect(x.out_of_scope).toEqual(oos);
    });
  }
  it("does not read deliverable counts or followers as money", () => {
    expect(parseMoney("1 Reel and 2 Stories, 250k followers")).toEqual([]);
  });
});

describe("quoted history is stripped", () => {
  it("drops 'On ... wrote:' and > lines", () => {
    const t = "Yes, 12000 works.\n\nOn Mon, 30 Nov 2026 at 10:00, Glowleaf <x@gmail.com> wrote:\n> Fee: ₹10,000\n> reply to us";
    expect(newText(t)).toBe("Yes, 12000 works.");
  });
});
