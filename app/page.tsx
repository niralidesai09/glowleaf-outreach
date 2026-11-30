import Link from "next/link";
import { after } from "next/server";
import { listCampaigns, listRejections, maybeAutoTick } from "@/lib/service";
import UploadForm from "./upload-form";
import { Icon, STATUS, ist } from "./ui";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STEPS = [
  { icon: "upload", title: "Upload the roster", body: "One Excel file with a Creators sheet and an Invitations sheet. A broken file is caught before anyone is emailed." },
  { icon: "chat", title: "Glowleaf negotiates", body: "Every creator is invited at their standard fee. Replies are read, countered once at the max, or escalated to you." },
  { icon: "summary", title: "You get one summary", body: "When every invitation is settled, the manager gets a single email with one line per creator." },
];

const RULES = [
  { icon: "shield", title: "Never above max", body: "The fee ceiling lives in code, not in the AI. Not even a clever reply can move it." },
  { icon: "hand", title: "Out-of-brief asks come to you", body: "Exclusivity or usage rights are neither agreed nor refused. You get an ESCALATION email." },
  { icon: "refresh", title: "One of each, then done", body: "One counter, one clarification, one reminder. Then the creator is marked and left alone." },
  { icon: "bell", title: "Opt-outs are final", body: "Anyone who asks to stop is never emailed again, in this campaign or the next." },
];

export default async function Home() {
  after(maybeAutoTick);
  let campaigns: Awaited<ReturnType<typeof listCampaigns>> = [] as never;
  let rejections: Awaited<ReturnType<typeof listRejections>> = [] as never;
  let dbError = "";
  try {
    [campaigns, rejections] = await Promise.all([listCampaigns(), listRejections()]);
  } catch (e) {
    dbError = String((e as Error)?.message ?? e);
  }

  return (
    <div className="space-y-20">
      {/* Hero + upload */}
      <section className="grid items-start gap-10 lg:grid-cols-[1.15fr_1fr]">
        <div className="animate-rise">
          <p className="inline-flex items-center gap-2 rounded-full bg-leaf-50 px-3 py-1 text-xs font-medium text-leaf-700 ring-1 ring-inset ring-leaf-200">
            <Icon name="leaf" className="h-3.5 w-3.5" /> Creator outreach, on autopilot
          </p>
          <h1 className="mt-5 font-display text-5xl leading-[1.02] tracking-tight sm:text-6xl">
            Book every creator.<br /><span className="italic text-leaf-600">Skip the back-and-forth.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-muted">
            Drop in your campaign roster. Glowleaf emails each creator, negotiates inside the budget you approved,
            flags anything unusual to you, and closes the loop with a single summary.
          </p>

          <ol id="how" className="stagger mt-10 grid scroll-mt-24 gap-3 sm:grid-cols-3" aria-label="How it works">
            {STEPS.map((s, k) => (
              <li key={s.title} style={{ ["--i" as string]: k + 2 }} className="rounded-2xl border border-line bg-card/70 p-4">
                <div className="flex items-center gap-2 text-leaf-600">
                  <span className="font-mono text-[11px] text-faint">0{k + 1}</span>
                  <Icon name={s.icon} className="h-4 w-4" />
                </div>
                <h2 className="mt-3 text-sm font-semibold">{s.title}</h2>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
        <div id="upload" className="animate-rise scroll-mt-24 [animation-delay:120ms] lg:sticky lg:top-24">
          <UploadForm />
        </div>
      </section>

      {dbError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          The database is unreachable right now, so campaigns can&apos;t be listed. Try again in a minute. ({dbError})
        </p>
      )}

      {/* Campaigns */}
      <section id="campaigns" className="scroll-mt-24" aria-labelledby="campaigns-h">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 id="campaigns-h" className="font-display text-3xl tracking-tight">Campaigns</h2>
            <p className="mt-1 text-sm text-muted">Open one to follow each creator&apos;s conversation as it happens.</p>
          </div>
          {campaigns.length > 0 && <span className="text-sm text-faint">{campaigns.length} total</span>}
        </div>

        {campaigns.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-card/50 px-6 py-14 text-center">
            <Icon name="file" className="mx-auto h-8 w-8 text-faint" />
            <p className="mt-3 font-medium">No campaigns yet</p>
            <p className="mt-1 text-sm text-muted">Upload a roster above, or try the sample roster to see it work in seconds.</p>
          </div>
        ) : (
          <ul className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((c, k) => {
              const segs = [
                ["CONFIRMED", c.confirmed], ["ESCALATED", c.escalated], ["DECLINED", c.declined], ["NO_RESPONSE", c.no_response],
              ] as const;
              const open = c.total - c.resolved;
              return (
                <li key={c.id} style={{ ["--i" as string]: Math.min(k, 12) }}>
                  <Link href={`/campaigns/${c.id}`}
                    className="group block h-full rounded-2xl border border-line bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_8px_30px_-12px_rgba(28,38,32,0.18)]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate font-semibold">{c.campaign_name || c.file_name}</h3>
                        <p className="mt-0.5 truncate text-xs text-faint">{ist(c.created_at)} · <span className="font-mono">{c.ref}</span></p>
                      </div>
                      {c.summary_sent_at ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-leaf-50 px-2 py-0.5 text-[11px] font-medium text-leaf-700 ring-1 ring-inset ring-leaf-200"><Icon name="check" className="h-3 w-3" />Wrapped</span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800 ring-1 ring-inset ring-sky-200">{open} open</span>
                      )}
                    </div>
                    <div className="mt-5 flex h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                      {segs.map(([s, n]) => n > 0 && <span key={s} className={`bar-seg ${STATUS[s].bar}`} style={{ flexGrow: n }} />)}
                      {open > 0 && <span className="bar-seg bg-transparent" style={{ flexGrow: open }} />}
                    </div>
                    <p className="mt-3 flex items-center justify-between text-xs text-muted">
                      <span><b className="font-semibold text-ink">{c.resolved}</b> of {c.total} settled · {c.confirmed} confirmed{c.escalated ? ` · ${c.escalated} need you` : ""}</span>
                      <Icon name="arrow" className="h-4 w-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Guardrails */}
      <section aria-labelledby="rules-h">
        <h2 id="rules-h" className="font-display text-3xl tracking-tight">Rules it never breaks</h2>
        <p className="mt-1 text-sm text-muted">The AI only reads what a creator wrote. These decisions are made by plain code, every time.</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {RULES.map((r) => (
            <li key={r.title} className="rounded-2xl border border-line bg-card p-5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-leaf-50 text-leaf-600"><Icon name={r.icon} className="h-[18px] w-[18px]" /></span>
              <h3 className="mt-4 text-sm font-semibold">{r.title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{r.body}</p>
            </li>
          ))}
        </ul>
      </section>

      {rejections.length > 0 && (
        <section aria-labelledby="rej-h">
          <h2 id="rej-h" className="text-lg font-semibold">Rejected uploads</h2>
          <p className="mt-1 text-sm text-muted">These files had problems. Nothing was sent to any creator; the manager was told what to fix.</p>
          <ul className="mt-4 space-y-2">
            {rejections.map((r) => (
              <li key={r.id}>
                <details className="group rounded-xl border border-line bg-card px-4 py-3 text-sm open:border-amber-200 open:bg-amber-50/40">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded">
                    <span className="min-w-0 truncate"><span className="font-medium">{r.file_name}</span> <span className="text-faint">· {ist(r.created_at)}</span></span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-amber-800">
                      {r.errors.length} problem{r.errors.length === 1 ? "" : "s"}
                      <Icon name="arrow" className="h-3.5 w-3.5 rotate-90 transition-transform group-open:-rotate-90" />
                    </span>
                  </summary>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-amber-900">{r.errors.map((e: string, i: number) => <li key={i}>{e}</li>)}</ul>
                  {r.notified.length > 0 && <p className="mt-2 text-xs text-muted">Manager notified: {r.notified.join(", ")}</p>}
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
