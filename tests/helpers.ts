import * as XLSX from "xlsx";

export type Rows = (string | number | null)[][];

export const CREATOR_HEAD = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
export const INVITE_HEAD = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

export function book(sheets: Record<string, Rows>): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

export const goodCreators: Rows = [
  CREATOR_HEAD,
  ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ["C002", "Arjun Mehta", "arjun@example.com", "Wellness", 8000, 10000],
];
export const goodInvites: Rows = [
  INVITE_HEAD,
  ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"],
  ["INV-002", "C002", "Glow Serum Launch", "1 Reel", "2026-12-15", "manager@example.com"],
];
