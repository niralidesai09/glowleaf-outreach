"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, inr } from "../../ui";

const LEAF_COLORS = ["#3e7d5a", "#5e9a77", "#24553b", "#bcd8c5", "#e7b99a", "#a9552c"];

/** The surprise: when a campaign wraps, leaves fall and the result is told as a story, not a table. */
export default function Celebration({ confirmed, total, committed, saved, escalated, managers, onClose }: {
  confirmed: number; total: number; committed: number; saved: number; escalated: number; managers: string[]; onClose: () => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [count, setCount] = useState(0);
  const leaves = useMemo(() => Array.from({ length: 34 }, (_, k) => ({
    x: `${(k * 37) % 100}vw`, s: `${14 + ((k * 7) % 16)}px`, d: `${4.5 + ((k * 13) % 30) / 10}s`, delay: `${((k * 17) % 22) / 10}s`,
    r: `${(k * 53) % 360}deg`, sway: `${((k % 5) - 2) * 6}vw`, c: LEAF_COLORS[k % LEAF_COLORS.length],
  })), []);

  // Count the saving up, like a scoreboard.
  useEffect(() => {
    if (!saved) return;
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / 1400);
      setCount(Math.round(saved * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [saved]);

  useEffect(() => {
    btn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pct = total ? Math.round((confirmed / total) * 100) : 0;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="presentation">
      <div className="absolute inset-0 animate-fade bg-ink/35 backdrop-blur-sm" onClick={onClose} aria-hidden />
      {leaves.map((l, k) => (
        <svg key={k} viewBox="0 0 24 24" aria-hidden className="leaf z-[61]"
          style={{ ["--x" as string]: l.x, ["--s" as string]: l.s, ["--d" as string]: l.d, ["--delay" as string]: l.delay, ["--r" as string]: l.r, ["--sway" as string]: l.sway }}>
          <path d="M4 20C4 9 10 4 21 3c0 11-6 17-17 17Z" fill={l.c} />
          <path d="M4 20 14 10" stroke="#fff" strokeOpacity=".5" strokeWidth="1.2" />
        </svg>
      ))}
      <div role="dialog" aria-modal="true" aria-labelledby="cel-h" className="relative z-[62] w-full max-w-md animate-pop overflow-hidden rounded-[28px] bg-card text-center shadow-2xl">
        <div className="bg-gradient-to-b from-leaf-50 to-card px-8 pb-2 pt-9">
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-leaf-600 text-white shadow-lg shadow-leaf-600/30">
            <Icon name="leaf" className="h-7 w-7" />
          </span>
          <h2 id="cel-h" className="mt-5 font-display text-4xl tracking-tight">That&apos;s a wrap.</h2>
          <p className="mt-2 text-sm text-muted">Every creator is accounted for, and the summary is in {managers.length === 1 ? "the manager's" : "each manager's"} inbox.</p>
        </div>
        <dl className="grid grid-cols-3 gap-2 px-6 py-6">
          <div><dt className="text-[11px] text-faint">Booked</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{confirmed}<span className="text-sm text-faint">/{total}</span></dd></div>
          <div><dt className="text-[11px] text-faint">Committed</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{inr(committed)}</dd></div>
          <div><dt className="text-[11px] text-faint">Under max</dt><dd className="mt-1 text-2xl font-semibold tabular-nums text-leaf-600">{inr(count)}</dd></div>
        </dl>
        <p className="px-8 text-xs leading-relaxed text-muted">
          {pct}% of invitations became deals without a single fee above its approved max.
          {escalated ? ` ${escalated} creator${escalated === 1 ? " is" : "s are"} waiting on your call.` : ""}
        </p>
        <div className="p-6">
          <button ref={btn} onClick={onClose} className="w-full rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white transition hover:bg-black active:scale-[0.99]">
            See the details
          </button>
        </div>
      </div>
    </div>
  );
}
