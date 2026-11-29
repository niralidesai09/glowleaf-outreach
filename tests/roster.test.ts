import { describe, expect, it } from "vitest";
import { parseFee, parseRoster } from "../lib/roster";
import { book, CREATOR_HEAD, goodCreators, goodInvites, INVITE_HEAD } from "./helpers";

const today = new Date("2026-11-30T00:00:00Z");
const run = (b: Uint8Array) => parseRoster(b, today);

describe("valid roster", () => {
  it("LOW: the template parses cleanly", () => {
    const r = run(book({ Creators: goodCreators, Invitations: goodInvites }));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.invitations[0]).toMatchObject({ invite_id: "INV-001", creator_id: "C001", post_deadline: "2026-12-15", manager_email: "manager@example.com" });
    expect(r.creators[0]).toMatchObject({ standard_fee: 10000, max_fee: 14000 });
  });
  it("HIGH: sheet names and headers are case/space tolerant; blank rows skipped", () => {
    const c = [["Creator ID", "Name", "Email", "Niche", "Standard Fee", "Max Fee"], ...goodCreators.slice(1), [null, null, null, null, null, null]];
    const r = run(book({ creators: c, " INVITATIONS ": goodInvites }));
    expect(r.ok).toBe(true);
  });
  it("HIGH: fees written as '10,000' or '₹14k' are read", () => {
    expect(parseFee("10,000")).toBe(10000);
    expect(parseFee("₹14k")).toBe(14000);
    expect(parseFee("abc")).toBeNull();
    expect(parseFee(-5)).toBeNull();
  });
  it("LOW: a past deadline is a warning, not a rejection", () => {
    const inv = [INVITE_HEAD, ["INV-001", "C001", "X", "1 Reel", "2025-01-01", "m@example.com"]];
    const r = run(book({ Creators: goodCreators, Invitations: inv }));
    expect(r.ok).toBe(true);
    expect(r.warnings.length).toBe(1);
  });
});

describe("rejections named in the brief (CRITICAL: nothing may go out)", () => {
  it("missing Invitations sheet", () => {
    const r = run(book({ Creators: goodCreators }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/Invitations" sheet is missing/);
  });
  it("missing Creators sheet", () => {
    const r = run(book({ Invitations: goodInvites }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/Creators" sheet is missing/);
    expect(r.managerEmails).toEqual(["manager@example.com"]); // can still be told
  });
  it("invitation for a creator not on the list", () => {
    const inv = [...goodInvites, ["INV-003", "C999", "X", "1 Reel", "2026-12-15", "manager@example.com"]];
    const r = run(book({ Creators: goodCreators, Invitations: inv }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/C999 is not on the Creators sheet/);
  });
  it("creator with no email", () => {
    const c = [CREATOR_HEAD, ["C001", "Riya Kapoor", "", "Skincare", 10000, 14000], goodCreators[2]];
    const r = run(book({ Creators: c, Invitations: goodInvites }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/C001\): creator has no email/);
  });
  it("invitation with no manager email", () => {
    const inv = [INVITE_HEAD, ["INV-001", "C001", "X", "1 Reel", "2026-12-15", ""]];
    const r = run(book({ Creators: goodCreators, Invitations: inv }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/no manager email/);
  });
});

describe("other edge cases (HIGH)", () => {
  const cases: [string, Record<string, unknown[][]>, RegExp][] = [
    ["missing column", { Creators: [CREATOR_HEAD.slice(0, 5), ["C001", "R", "r@example.com", "S", 1]], Invitations: goodInvites }, /missing column\(s\): max_fee/],
    ["empty invitations", { Creators: goodCreators, Invitations: [INVITE_HEAD] }, /has no invitations/],
    ["fully empty sheet", { Creators: goodCreators, Invitations: [] }, /sheet is empty/],
    ["duplicate invite id", { Creators: goodCreators, Invitations: [...goodInvites, goodInvites[1]] }, /appears more than once/],
    ["duplicate creator id", { Creators: [...goodCreators, goodCreators[1]], Invitations: goodInvites }, /appears more than once/],
    ["bad email", { Creators: [CREATOR_HEAD, ["C001", "R", "not-an-email", "S", 1, 2], goodCreators[2]], Invitations: goodInvites }, /not a valid email/],
    ["bad manager email", { Creators: goodCreators, Invitations: [INVITE_HEAD, ["INV-001", "C001", "X", "1 Reel", "2026-12-15", "boss@"]] }, /not a valid email/],
    ["non-numeric fee", { Creators: [CREATOR_HEAD, ["C001", "R", "r@example.com", "S", "lots", 14000]], Invitations: [goodInvites[0], goodInvites[1]] }, /standard_fee "lots"/],
    ["max below standard", { Creators: [CREATOR_HEAD, ["C001", "R", "r@example.com", "S", 15000, 14000]], Invitations: [goodInvites[0], goodInvites[1]] }, /lower than standard_fee/],
    ["bad date", { Creators: goodCreators, Invitations: [INVITE_HEAD, ["INV-001", "C001", "X", "1 Reel", "next week", "m@example.com"]] }, /not a valid date/],
    ["same creator twice", { Creators: goodCreators, Invitations: [...goodInvites, ["INV-003", "C001", "X", "1 Reel", "2026-12-15", "m@example.com"]] }, /invited more than once/],
    ["blank deliverables", { Creators: goodCreators, Invitations: [INVITE_HEAD, ["INV-001", "C001", "X", "", "2026-12-15", "m@example.com"]] }, /deliverables is blank/],
  ];
  for (const [name, sheets, re] of cases) {
    it(name, () => {
      const r = run(book(sheets as never));
      expect(r.ok).toBe(false);
      expect(r.errors.join(" | ")).toMatch(re);
    });
  }
  it("not an excel file at all", () => {
    const r = run(new TextEncoder().encode("hello,world\n1,2"));
    expect(r.ok).toBe(false);
  });
  it("random bytes", () => {
    const r = run(new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9, 9]));
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
  });
});
