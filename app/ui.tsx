/* Shared, presentation-only pieces used by both server and client components. */

export type StatusKey = "PENDING_SEND" | "AWAITING_REPLY" | "CONFIRMED" | "ESCALATED" | "DECLINED" | "NO_RESPONSE";

export const STATUS: Record<StatusKey, { label: string; hint: string; pill: string; bar: string; dot: string }> = {
  AWAITING_REPLY: { label: "Waiting for reply", hint: "Invitation sent. Glowleaf is waiting for the creator.", pill: "bg-sky-50 text-sky-800 ring-sky-200", bar: "bg-sky-300", dot: "bg-sky-500" },
  CONFIRMED: { label: "Confirmed", hint: "Clear yes to a specific fee within the approved max.", pill: "bg-leaf-50 text-leaf-700 ring-leaf-200", bar: "bg-leaf-500", dot: "bg-leaf-500" },
  ESCALATED: { label: "Needs you", hint: "Asked for something outside the brief (exclusivity or usage rights). Sent to the manager.", pill: "bg-violet-50 text-violet-800 ring-violet-200", bar: "bg-violet-400", dot: "bg-violet-500" },
  DECLINED: { label: "Declined", hint: "Said no, opted out, stayed unclear, or wanted more than the max.", pill: "bg-stone-100 text-stone-700 ring-stone-200", bar: "bg-stone-300", dot: "bg-stone-400" },
  NO_RESPONSE: { label: "No response", hint: "Silent after one reminder. Never contacted again.", pill: "bg-amber-50 text-amber-800 ring-amber-200", bar: "bg-amber-300", dot: "bg-amber-500" },
  PENDING_SEND: { label: "Sending", hint: "Invitation queued; it retries automatically.", pill: "bg-stone-50 text-stone-600 ring-stone-200", bar: "bg-stone-200", dot: "bg-stone-300" },
};
export const STATUS_ORDER: StatusKey[] = ["CONFIRMED", "ESCALATED", "AWAITING_REPLY", "DECLINED", "NO_RESPONSE", "PENDING_SEND"];

export function StatusPill({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const s = STATUS[status as StatusKey] ?? STATUS.PENDING_SEND;
  return (
    <span title={`${s.hint} (${status})`}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset ${s.pill} ${size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]"}`}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

export const inr = (n: number | null | undefined) => (n == null ? "–" : "₹" + Number(n).toLocaleString("en-IN"));
export const ist = (t: string | Date, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) =>
  new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...o });

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}

const AVATAR = ["bg-leaf-100 text-leaf-700", "bg-blush-100 text-blush-600", "bg-sky-100 text-sky-800", "bg-violet-100 text-violet-800", "bg-amber-100 text-amber-800"];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const k = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length;
  return (
    <span aria-hidden style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${AVATAR[k]}`}>{initials(name)}</span>
  );
}

/**
 * The negotiation at a glance: the shaded band is what Glowleaf may agree to (standard → max).
 * Hollow dot = what is on the table now, filled = agreed, red = the creator's ask when it is above max.
 */
export function FeeTrack({ standard, max, offered, final, asked, wide = false }: {
  standard: number; max: number; offered?: number | null; final?: number | null; asked?: number | null; wide?: boolean;
}) {
  const lo = standard * 0.7;
  const hi = Math.max(max, asked ?? 0, final ?? 0) * 1.12;
  const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  const label = `Standard ${inr(standard)}, max ${inr(max)}${final != null ? `, agreed ${inr(final)}` : offered != null ? `, on the table ${inr(offered)}` : ""}${asked != null ? `, creator asked ${inr(asked)}` : ""}`;
  return (
    <div role="img" aria-label={label} className={wide ? "w-full" : "w-28"}>
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line-strong" />
        <div className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-leaf-100 ring-1 ring-leaf-200"
          style={{ left: pos(standard), width: `calc(${pos(max)} - ${pos(standard)})` }} />
        {asked != null && asked > max && (
          <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 ring-2 ring-white" style={{ left: pos(asked) }} />
        )}
        {final != null ? (
          <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-leaf-600 ring-2 ring-white transition-[left] duration-700" style={{ left: pos(final) }} />
        ) : offered != null ? (
          <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-leaf-600 bg-white transition-[left] duration-700" style={{ left: pos(offered) }} />
        ) : null}
      </div>
      {wide && (
        <div className="relative mt-1 h-4 text-[11px] text-muted">
          <span className="absolute -translate-x-1/2" style={{ left: pos(standard) }}>{inr(standard)}</span>
          <span className="absolute -translate-x-1/2" style={{ left: pos(max) }}>{inr(max)} max</span>
          {asked != null && asked > max && <span className="absolute -translate-x-1/2 text-rose-600" style={{ left: pos(asked) }}>{inr(asked)}</span>}
        </div>
      )}
    </div>
  );
}

/* Minimal stroke icons (24px grid, currentColor). */
const P: Record<string, string> = {
  upload: "M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
  chat: "M7 8h10M7 12h6m-9 8 2.6-2.6A2 2 0 0 1 8 17h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v14Z",
  summary: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  shield: "M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Zm-3 9 2 2 4-4",
  hand: "M12 9V4.5a1.5 1.5 0 0 1 3 0V11m-3-2V3.5a1.5 1.5 0 0 0-3 0V11m0 0V6.5a1.5 1.5 0 0 0-3 0V14a7 7 0 0 0 7 7h1a6 6 0 0 0 6-6v-3.5a1.5 1.5 0 0 0-3 0V11",
  bell: "M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7Zm4 11a2 2 0 0 0 4 0",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h4",
  refresh: "M20 11a8 8 0 0 0-14.9-3M4 4v4h4m-4 5a8 8 0 0 0 14.9 3M20 20v-4h-4",
  forward: "M5 5l7 7-7 7M13 5l7 7-7 7",
  close: "M6 6l12 12M18 6 6 18",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  back: "M19 12H5m6 6-6-6 6-6",
  download: "M12 4v12m0 0-4-4m4 4 4-4M4 20h16",
  spark: "M12 3v4m0 10v4M3 12h4m10 0h4M6.3 6.3l2.8 2.8m5.8 5.8 2.8 2.8m0-11.4-2.8 2.8m-5.8 5.8-2.8 2.8",
  check: "M5 12.5 10 17 19 7",
  copy: "M9 9h10v10H9zM5 15V5h10",
  search: "m20 20-4.2-4.2M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
  keyboard: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm4 2h.01M11 9h.01M15 9h.01M7 13h.01M17 13h.01M9 16h6",
  send: "M4 12 20 4l-6 16-3-7-7-1Z",
  info: "M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  leaf: "M5 19C5 9 11 4 20 4c0 9-5 15-15 15Zm0 0 8-8",
};
export function Icon({ name, className = "h-4 w-4" }: { name: keyof typeof P | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d={P[name] ?? P.info} />
    </svg>
  );
}

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className="h-7 w-7">
      <circle cx="16" cy="16" r="15" className="fill-leaf-600" />
      <path d="M9 22c0-8 5-12.5 14-12.5 0 8.5-5 12.5-14 12.5Zm0 0 7-7" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
