"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./ui";

type Result = { ok: boolean; campaign_id?: string; errors?: string[]; warnings?: string[]; manager_notified?: string[]; invitations?: unknown[] };

const STAGES = ["Reading the file", "Checking every row", "Sending invitations"];

export default function UploadForm() {
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [res, setRes] = useState<Result | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const errRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!busy) return;
    setStage(0);
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 900);
    return () => clearInterval(t);
  }, [busy]);

  useEffect(() => { if (res && !res.ok) errRef.current?.focus(); }, [res]);

  function pick(f: File | null | undefined) {
    setRes(null);
    if (!f) return;
    if (!/\.xlsx?$/i.test(f.name)) {
      setFile(null);
      setRes({ ok: false, errors: [`"${f.name}" isn't an Excel file. Upload the roster as .xlsx.`] });
      return;
    }
    setFile(f);
  }

  async function send(f: File) {
    setBusy(true); setRes(null);
    try {
      const form = new FormData();
      form.append("file", f, f.name);
      const r = await fetch("/api/campaigns", { method: "POST", body: form });
      const j: Result = await r.json().catch(() => ({ ok: false, errors: [`The server returned an error (${r.status}). Try again.`] }));
      setRes(j);
      if (j.ok && j.campaign_id) window.location.href = `/campaigns/${j.campaign_id}?new=1`;
    } catch {
      setRes({ ok: false, errors: ["Couldn't reach the server. Check your connection and try again."] });
    } finally {
      setBusy(false);
    }
  }

  async function trySample() {
    setBusy(true);
    try {
      const b = await (await fetch("/Glowleaf_Sample_Roster.xlsx")).blob();
      await send(new File([b], "Glowleaf_Sample_Roster.xlsx", { type: b.type }));
    } catch {
      setBusy(false);
      setRes({ ok: false, errors: ["Couldn't load the sample roster. Try again."] });
    }
  }

  const done = res?.ok && res.campaign_id;

  return (
    <div className="rounded-3xl border border-line bg-card p-2 shadow-[0_20px_60px_-30px_rgba(28,38,32,0.35)]">
      <form onSubmit={(e) => { e.preventDefault(); if (file) send(file); else input.current?.click(); }} className="rounded-[20px] bg-paper/60 p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold">Start a campaign</h2>
          <a href="/Glowleaf_Input_Template.xlsx" download className="inline-flex items-center gap-1 rounded text-xs text-muted underline-offset-4 hover:text-ink hover:underline">
            <Icon name="download" className="h-3.5 w-3.5" /> Template
          </a>
        </div>

        <label
          htmlFor="roster"
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-9 text-center transition-all duration-200 ${
            drag ? "scale-[1.01] border-leaf-500 bg-leaf-50" : file ? "border-leaf-200 bg-card" : "border-line-strong bg-card hover:border-leaf-400 hover:bg-leaf-50/40"
          }`}
        >
          {file ? (
            <>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-leaf-50 text-leaf-600 animate-pop"><Icon name="file" className="h-5 w-5" /></span>
              <span className="mt-3 max-w-full truncate text-sm font-medium">{file.name}</span>
              <span className="mt-0.5 text-xs text-muted">{(file.size / 1024).toFixed(1)} KB · <span className="underline underline-offset-2">choose a different file</span></span>
            </>
          ) : (
            <>
              <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl bg-leaf-50 text-leaf-600 transition-transform ${drag ? "-translate-y-1" : ""}`}><Icon name="upload" className="h-5 w-5" /></span>
              <span className="mt-3 text-sm font-medium">Drop your roster here, or <span className="text-leaf-600 underline underline-offset-2">browse</span></span>
              <span className="mt-0.5 text-xs text-muted">Excel (.xlsx) with Creators and Invitations sheets</span>
            </>
          )}
          <input ref={input} id="roster" name="file" type="file" className="sr-only"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => pick(e.target.files?.[0])} />
        </label>

        <button type="submit" disabled={busy || !!done}
          className="group mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-leaf-600 px-4 py-3 text-sm font-medium text-white shadow-sm transition-all hover:bg-leaf-700 active:scale-[0.99] disabled:cursor-wait disabled:opacity-80">
          {busy || done ? (
            <span className="flex items-center gap-2" aria-live="polite">
              <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              {done ? "Opening your campaign" : STAGES[stage]}…
            </span>
          ) : (
            <>{file ? "Upload and start outreach" : "Choose a roster"} <Icon name="arrow" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></>
          )}
        </button>

        <div className="mt-4 flex items-center gap-3 text-xs text-faint" aria-hidden>
          <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
        </div>
        <button type="button" onClick={trySample} disabled={busy || !!done}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-line-strong bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:border-leaf-400 hover:bg-leaf-50/50 disabled:opacity-60">
          <Icon name="spark" className="h-4 w-4 text-leaf-600" /> Try it with a sample roster
        </button>
        <p className="mt-2 text-center text-[11px] text-faint">8 made-up creators on example.com addresses. Nobody real is emailed.</p>

        {res && !res.ok && (
          <div ref={errRef} tabIndex={-1} role="alert" className="mt-5 animate-pop rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 outline-none">
            <p className="font-semibold">This roster can&apos;t be used yet</p>
            <p className="mt-0.5 text-rose-800">Nothing was sent to any creator. Fix these and upload again:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">{res.errors?.map((e, i) => <li key={i}>{e}</li>)}</ul>
            {res.manager_notified?.length ? <p className="mt-3 text-xs text-rose-700">We also emailed the manager: {res.manager_notified.join(", ")}</p> : null}
          </div>
        )}
      </form>
    </div>
  );
}
