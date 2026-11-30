// Builds public/Glowleaf_Sample_Roster.xlsx: a realistic 8-creator roster on reserved example.com
// addresses (always simulated), used by the "Try the sample roster" button.
import * as XLSX from "xlsx";
import * as fs from "node:fs";
XLSX.set_fs(fs);
const C = [
  ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"],
  ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ["C002", "Arjun Mehta", "arjun.mehta@example.com", "Men's grooming", 8000, 11000],
  ["C003", "Sana Qureshi", "sana.qureshi@example.com", "Clean beauty", 12000, 15000],
  ["C004", "Dev Iyer", "dev.iyer@example.com", "Lifestyle", 9000, 12000],
  ["C005", "Meher Gill", "meher.gill@example.com", "Skincare", 15000, 18000],
  ["C006", "Kabir Rao", "kabir.rao@example.com", "Fitness", 7000, 9000],
  ["C007", "Ananya Bose", "ananya.bose@example.com", "Makeup", 11000, 13000],
  ["C008", "Tara Nair", "tara.nair@example.com", "Wellness", 6000, 8000],
];
const I = [["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"]];
C.slice(1).forEach((c, k) => I.push([`INV-00${k + 1}`, c[0] as string, "Glow Serum Launch", k % 2 ? "2 Stories" : "1 Reel and 2 Stories", "2026-12-20", "manager@example.com"]));
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(C), "Creators");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(I), "Invitations");
XLSX.writeFile(wb, "public/Glowleaf_Sample_Roster.xlsx");
console.log("ok");
