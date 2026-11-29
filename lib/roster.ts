import * as XLSX from "xlsx";
import type { Creator, InvitationRow } from "./types";

export interface RosterResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  creators: Creator[];
  invitations: InvitationRow[];
  /** Valid manager addresses found anywhere in the file, used to report errors. */
  managerEmails: string[];
}

const CREATOR_COLS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"] as const;
const INVITE_COLS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"] as const;

const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]{2,}$/;

export function isEmail(v: string): boolean {
  return EMAIL_RE.test(v.trim());
}

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

/** Accepts 10000, "10,000", "₹10000", "10k", "10000.0". Returns null if not a clean positive number. */
export function parseFee(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  let s = cellText(v).toLowerCase().replace(/[₹,\s]|inr|rs\.?/g, "");
  if (!s) return null;
  let mult = 1;
  if (/^\d+(\.\d+)?k$/.test(s)) { mult = 1000; s = s.slice(0, -1); }
  else if (/^\d+(\.\d+)?l$/.test(s)) { mult = 100000; s = s.slice(0, -1); }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * mult);
  return n > 0 ? n : null;
}

/** Excel serial, Date, "2026-12-15", "15/12/2026" -> "YYYY-MM-DD" or null. */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) {
    // SheetJS gives local-midnight dates; read the calendar fields, not UTC.
    const y = v.getFullYear(), m = v.getMonth() + 1, d = v.getDate();
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const p = XLSX.SSF.parse_date_code(v);
    if (p) return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
  }
  const s = cellText(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return valid(+m[3], +m[2], +m[1]); // Indian format: day first
  return null;
}

function valid(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function findSheet(wb: XLSX.WorkBook, name: string): XLSX.WorkSheet | null {
  const key = wb.SheetNames.find((n) => norm(n) === norm(name));
  return key ? wb.Sheets[key] : null;
}

type Row = { rowNum: number; cells: Record<string, unknown> };

function readRows(ws: XLSX.WorkSheet, cols: readonly string[], sheet: string, errors: string[]): Row[] | null {
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
  const headerIdx = grid.findIndex((r) => Array.isArray(r) && r.some((c) => cellText(c) !== ""));
  if (headerIdx === -1) {
    errors.push(`The "${sheet}" sheet is empty. It needs a header row with: ${cols.join(", ")}.`);
    return null;
  }
  const header = (grid[headerIdx] as unknown[]).map(norm);
  const missing = cols.filter((c) => !header.includes(c));
  if (missing.length) {
    errors.push(`The "${sheet}" sheet is missing column(s): ${missing.join(", ")}. Expected: ${cols.join(", ")}.`);
    return null;
  }
  const rows: Row[] = [];
  for (let i = headerIdx + 1; i < grid.length; i++) {
    const r = (grid[i] as unknown[]) ?? [];
    if (!r.some((c) => cellText(c) !== "")) continue; // skip blank rows
    const cells: Record<string, unknown> = {};
    for (const c of cols) cells[c] = r[header.indexOf(c)];
    rows.push({ rowNum: i + 1, cells });
  }
  return rows;
}

export function parseRoster(buf: ArrayBuffer | Uint8Array, today = new Date()): RosterResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const out: RosterResult = { ok: false, errors, warnings, creators: [], invitations: [], managerEmails: [] };

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "array", cellDates: true });
  } catch {
    errors.push("The file could not be read as an Excel workbook. Upload the roster as an .xlsx file using the Glowleaf template.");
    return out;
  }
  if (!wb.SheetNames?.length) {
    errors.push("The file has no sheets. Upload the roster using the Glowleaf template.");
    return out;
  }

  const cWs = findSheet(wb, "Creators");
  const iWs = findSheet(wb, "Invitations");
  if (!cWs) errors.push('The "Creators" sheet is missing.');
  if (!iWs) errors.push('The "Invitations" sheet is missing.');

  const cRows = cWs ? readRows(cWs, CREATOR_COLS, "Creators", errors) : null;
  const iRows = iWs ? readRows(iWs, INVITE_COLS, "Invitations", errors) : null;

  // Collect manager emails early so a broken file can still be reported to someone.
  if (iRows) {
    const set = new Set<string>();
    for (const r of iRows) {
      const e = cellText(r.cells.manager_email).toLowerCase();
      if (e && isEmail(e)) set.add(e);
    }
    out.managerEmails = [...set];
  }
  if (!cRows || !iRows) return out;

  if (cRows.length === 0) errors.push('The "Creators" sheet has no creators.');
  if (iRows.length === 0) errors.push('The "Invitations" sheet has no invitations.');

  const creators = new Map<string, Creator>();
  for (const { rowNum, cells } of cRows) {
    const where = `Creators row ${rowNum}`;
    const id = cellText(cells.creator_id);
    const name = cellText(cells.name);
    const email = cellText(cells.email).toLowerCase();
    const label = id ? `${where} (${id})` : where;
    if (!id) { errors.push(`${where}: creator_id is blank.`); continue; }
    if (creators.has(id.toUpperCase())) { errors.push(`${label}: creator_id ${id} appears more than once.`); continue; }
    if (!name) errors.push(`${label}: name is blank.`);
    if (!email) errors.push(`${label}: creator has no email address.`);
    else if (!isEmail(email)) errors.push(`${label}: "${cellText(cells.email)}" is not a valid email address.`);
    const std = parseFee(cells.standard_fee);
    const max = parseFee(cells.max_fee);
    if (std === null) errors.push(`${label}: standard_fee "${cellText(cells.standard_fee)}" is missing or not a positive number.`);
    if (max === null) errors.push(`${label}: max_fee "${cellText(cells.max_fee)}" is missing or not a positive number.`);
    if (std !== null && max !== null && max < std)
      errors.push(`${label}: max_fee (${max}) is lower than standard_fee (${std}).`);
    creators.set(id.toUpperCase(), {
      creator_id: id, name, email, niche: cellText(cells.niche),
      standard_fee: std ?? 0, max_fee: max ?? 0,
    });
  }

  const seenInvites = new Set<string>();
  const seenPairs = new Set<string>();
  const todayStr = today.toISOString().slice(0, 10);
  for (const { rowNum, cells } of iRows) {
    const where = `Invitations row ${rowNum}`;
    const inv = cellText(cells.invite_id).toUpperCase();
    const label = inv ? `${where} (${inv})` : where;
    if (!inv) { errors.push(`${where}: invite_id is blank.`); continue; }
    if (/[[\]]/.test(inv)) errors.push(`${label}: invite_id must not contain square brackets.`);
    if (seenInvites.has(inv)) { errors.push(`${label}: invite_id ${inv} appears more than once.`); continue; }
    seenInvites.add(inv);

    const cid = cellText(cells.creator_id);
    const creator = creators.get(cid.toUpperCase());
    if (!cid) errors.push(`${label}: creator_id is blank.`);
    else if (!creator) errors.push(`${label}: creator ${cid} is not on the Creators sheet.`);
    else if (seenPairs.has(cid.toUpperCase())) errors.push(`${label}: creator ${cid} is invited more than once in this file.`);
    if (cid) seenPairs.add(cid.toUpperCase());

    const campaign = cellText(cells.campaign);
    const deliverables = cellText(cells.deliverables);
    if (!campaign) errors.push(`${label}: campaign is blank.`);
    if (!deliverables) errors.push(`${label}: deliverables is blank.`);

    const deadline = parseDate(cells.post_deadline);
    if (!cellText(cells.post_deadline)) errors.push(`${label}: post_deadline is blank.`);
    else if (!deadline) errors.push(`${label}: post_deadline "${cellText(cells.post_deadline)}" is not a valid date (use YYYY-MM-DD).`);
    else if (deadline < todayStr) warnings.push(`${label}: post_deadline ${deadline} is already in the past.`);

    const mgr = cellText(cells.manager_email).toLowerCase();
    if (!mgr) errors.push(`${label}: invitation has no manager email.`);
    else if (!isEmail(mgr)) errors.push(`${label}: manager email "${cellText(cells.manager_email)}" is not a valid email address.`);

    out.invitations.push({
      invite_id: inv, creator_id: creator?.creator_id ?? cid, campaign, deliverables,
      post_deadline: deadline ?? "", manager_email: mgr,
    });
  }

  out.creators = [...creators.values()];
  out.ok = errors.length === 0;
  return out;
}
