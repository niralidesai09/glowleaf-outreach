"use client";
import { useState } from "react";

type Result = { ok: boolean; campaign_id?: string; errors?: string[]; warnings?: string[]; manager_notified?: string[] };

export default function UploadForm() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const f = form.get("file") as File | null;
    if (!f || !f.size) { setRes({ ok: false, errors: ["Choose the roster .xlsx file first."] }); return; }
    setBusy(true); setRes(null);
    try {
      const r = await fetch("/api/campaigns", { method: "POST", body: form });
      const j: Result = await r.json().catch(() => ({ ok: false, errors: [`Server returned ${r.status}.`] }));
      setRes(j);
      if (j.ok && j.campaign_id) window.location.href = `/campaigns/${j.campaign_id}`;
    } catch {
      setRes({ ok: false, errors: ["Upload failed: could not reach the server."] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <h2 className="font-semibold">Upload campaign roster</h2>
      <p className="mt-1 text-sm text-stone-500">Excel template with a <b>Creators</b> and an <b>Invitations</b> sheet.</p>
      <input name="file" type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="mt-4 block w-full rounded-lg border border-stone-300 p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-stone-100 file:px-3 file:py-1.5" />
      <button disabled={busy} className="mt-4 w-full rounded-lg bg-emerald-700 px-4 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-60">
        {busy ? "Validating and sending invites…" : "Upload and start outreach"}
      </button>
      <a href="/Glowleaf_Input_Template.xlsx" className="mt-3 block text-center text-xs text-stone-500 underline">Download the template</a>
      {res && !res.ok && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-medium">Roster rejected. Nothing was sent to creators.</p>
          <ul className="mt-1 list-disc pl-5">{res.errors?.map((e, i) => <li key={i}>{e}</li>)}</ul>
          {res.manager_notified?.length ? <p className="mt-2 text-xs">Manager notified: {res.manager_notified.join(", ")}</p> : null}
        </div>
      )}
    </form>
  );
}
