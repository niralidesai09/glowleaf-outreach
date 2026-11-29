"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Data = { campaign: any; invitations: any[]; messages: any[]; events: any[]; summary: string[]; done: boolean };

const BADGE: Record<string, string> = {
  CONFIRMED: "bg-emerald-100 text-emerald-800",
  DECLINED: "bg-stone-200 text-stone-700",
  NO_RESPONSE: "bg-amber-100 text-amber-800",
  ESCALATED: "bg-violet-100 text-violet-800",
  AWAITING_REPLY: "bg-sky-100 text-sky-800",
  PENDING_SEND: "bg-stone-100 text-stone-600",
};
const inr = (n: number | null | undefined) => (n == null ? "-" : "₹" + Number(n).toLocaleString("en-IN"));
const time = (t: string) => new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

const SAMPLES = [
  "Yes, happy to do it!",
  "I'd need 12,000 for this one.",
  "My rate is 20k. Another brand is paying me that.",
  "Ok, but I'd want 3 months exclusivity.",
  "Can you also let us reuse the reel in paid ads? Fine otherwise.",
  "hmm, maybe, let me see",
  "Not interested, thanks.",
  "Please stop emailing me.",
];

export default function Dashboard({ id, initial }: { id: string; initial: Data }) {
  const [data, setData] = useState<Data>(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");

  const refresh = useCallback(async (runTick = false) => {
    if (runTick) await fetch("/api/tick", { method: "POST" }).catch(() => {});
    const r = await fetch(`/api/campaigns/${id}`, { cache: "no-store" });
    if (r.ok) {
      const j = await r.json();
      setData((d) => ({ ...d, ...j }));
    }
  }, [id]);

  // While this page is open it also drives the scheduler, on top of the background cron.
  useEffect(() => {
    const t = setInterval(() => refresh(true), 20000);
    return () => clearInterval(t);
  }, [refresh]);

  async function simulate(inviteId: string, text: string) {
    setBusy(inviteId);
    setNote("");
    const r = await fetch("/api/simulate/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ campaign_id: id, invite_id: inviteId, text }) });
    const j = await r.json().catch(() => ({}));
    setNote(j.explain ? `${inviteId}: ${j.explain}` : j.error || j.decision || "");
    await refresh();
    setBusy("");
  }

  async function advance() {
    setBusy("advance");
    await fetch("/api/simulate/advance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ campaign_id: id }) });
    await refresh();
    setBusy("");
  }

  const c = data.campaign;
  const counts: Record<string, number> = {};
  for (const i of data.invitations) counts[i.status] = (counts[i.status] || 0) + 1;
  const managerMsgs = data.messages.filter((m) => m.kind === "summary" || m.kind === "escalation");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">← All campaigns</Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{data.invitations[0]?.campaign_name ?? c.file_name}</h1>
          <p className="text-sm text-stone-500">{c.file_name} · ref <span className="font-mono">{c.ref}</span> · uploaded {new Date(c.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => refresh(true)} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm hover:bg-stone-50">Check for replies now</button>
          <button onClick={advance} disabled={!!busy} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm hover:bg-stone-50 disabled:opacity-50" title="Demo: pretend the silence window has passed">
            {busy === "advance" ? "…" : "Skip waiting time (demo)"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {["AWAITING_REPLY", "CONFIRMED", "ESCALATED", "DECLINED", "NO_RESPONSE"].map((s) => (
          <div key={s} className="rounded-xl border border-stone-200 bg-white p-3">
            <div className="text-xs text-stone-500">{s.replace("_", " ")}</div>
            <div className="text-2xl font-semibold">{counts[s] || 0}</div>
          </div>
        ))}
      </div>

      <div className={`rounded-xl border p-4 ${data.done ? "border-emerald-200 bg-emerald-50" : "border-stone-200 bg-white"}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Creator outreach summary</h2>
          <span className="text-xs text-stone-500">{c.summary_sent_at ? `Emailed to manager at ${time(c.summary_sent_at)}` : data.done ? "Sending…" : "Sent automatically once every invitation is resolved"}</span>
        </div>
        <pre className="mt-2 overflow-x-auto font-mono text-sm leading-6">{data.summary.join("\n")}</pre>
      </div>

      {note && <p className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900">{note}</p>}

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-stone-500">
            <tr><th className="px-3 py-2">Invite</th><th className="px-3 py-2">Creator</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Standard / Max</th><th className="px-3 py-2">On the table</th><th className="px-3 py-2">Agreed</th><th className="px-3 py-2">Latest</th><th /></tr>
          </thead>
          <tbody>
            {data.invitations.map((i) => {
              const msgs = data.messages.filter((m) => m.invitation_id === i.id);
              const isOpen = open === i.id;
              return (
                <FragmentRow key={i.id}>
                  <tr className="border-t border-stone-100 align-top">
                    <td className="px-3 py-2 font-mono text-xs">{i.invite_id}</td>
                    <td className="px-3 py-2"><div>{i.creator_name}</div><div className="text-xs text-stone-500">{i.creator_email}</div></td>
                    <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[i.status] || ""}`}>{i.status}</span></td>
                    <td className="px-3 py-2 whitespace-nowrap">{inr(i.standard_fee)} / {inr(i.max_fee)}</td>
                    <td className="px-3 py-2">{inr(i.offered_fee)}</td>
                    <td className="px-3 py-2 font-medium">{inr(i.final_fee)}</td>
                    <td className="px-3 py-2 max-w-xs text-xs text-stone-600">{i.note || "Invitation sent, waiting for reply."}</td>
                    <td className="px-3 py-2"><button onClick={() => setOpen(isOpen ? null : i.id)} className="text-xs text-emerald-700 hover:underline">{isOpen ? "Hide" : `Thread (${msgs.length})`}</button></td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-stone-50">
                      <td colSpan={8} className="px-3 py-3">
                        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
                          <div className="space-y-2">
                            {msgs.map((m) => (
                              <div key={m.id} className={`rounded-lg border p-3 text-xs ${m.direction === "in" ? "border-sky-200 bg-white" : "border-stone-200 bg-white"}`}>
                                <div className="flex justify-between text-stone-500">
                                  <span>{m.direction === "in" ? `From ${m.from_email}` : `To ${m.to_email}`} · {m.kind}{m.transport === "sim" ? " · simulated" : ""}</span>
                                  <span>{time(m.created_at)}</span>
                                </div>
                                <div className="mt-1 font-medium">{m.subject}</div>
                                <pre className="mt-1 whitespace-pre-wrap font-sans text-stone-700">{m.body}</pre>
                                {m.extraction && <div className="mt-2 rounded bg-stone-100 p-2 font-mono text-[11px] text-stone-600">AI read: {JSON.stringify(m.extraction)}</div>}
                              </div>
                            ))}
                          </div>
                          <div>
                            <p className="text-xs font-medium text-stone-600">Simulate a creator reply</p>
                            <p className="mb-2 text-[11px] text-stone-500">Goes through the same AI reading and rules as a real email.</p>
                            <ReplyBox disabled={busy === i.invite_id} onSend={(t) => simulate(i.invite_id, t)} />
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </FragmentRow>
              );
            })}
          </tbody>
        </table>
      </div>

      {managerMsgs.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">Emails to the manager</h2>
          <div className="space-y-2">
            {managerMsgs.map((m) => (
              <details key={m.id} className="rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm">
                <summary className="cursor-pointer"><span className="font-medium">{m.subject}</span> <span className="text-stone-500">to {m.to_email} · {time(m.created_at)}</span></summary>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-stone-700">{m.body}</pre>
              </details>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-semibold">Audit log</h2>
        <ol className="max-h-80 space-y-1 overflow-y-auto rounded-xl border border-stone-200 bg-white p-3 text-xs">
          {[...data.events].reverse().map((e, k) => {
            const inv = data.invitations.find((i) => i.id === e.invitation_id);
            return <li key={k} className="text-stone-600"><span className="text-stone-400">{time(e.created_at)}</span> <span className="font-mono">{inv?.invite_id ?? "campaign"}</span> · <b>{e.type}</b> {e.detail}</li>;
          })}
        </ol>
      </section>
    </div>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function ReplyBox({ onSend, disabled }: { onSend: (t: string) => void; disabled: boolean }) {
  const [text, setText] = useState("");
  return (
    <div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Type what the creator says…" className="w-full rounded-lg border border-stone-300 p-2 text-sm" />
      <div className="mt-1 flex flex-wrap gap-1">
        {SAMPLES.map((s) => (
          <button key={s} onClick={() => setText(s)} className="rounded-full border border-stone-300 bg-white px-2 py-0.5 text-[11px] text-stone-600 hover:bg-stone-100">{s.length > 28 ? s.slice(0, 28) + "…" : s}</button>
        ))}
      </div>
      <button disabled={disabled || !text.trim()} onClick={() => { onSend(text); setText(""); }} className="mt-2 rounded-lg bg-stone-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">
        {disabled ? "Processing…" : "Send as creator"}
      </button>
    </div>
  );
}
