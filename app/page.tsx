import { listCampaigns, listRejections } from "@/lib/service";
import { transport } from "@/lib/mailer";
import UploadForm from "./upload-form";

export const dynamic = "force-dynamic";

export default async function Home() {
  let campaigns: Awaited<ReturnType<typeof listCampaigns>> = [] as never;
  let rejections: Awaited<ReturnType<typeof listRejections>> = [] as never;
  let dbError = "";
  try {
    [campaigns, rejections] = await Promise.all([listCampaigns(), listRejections()]);
  } catch (e) {
    dbError = String((e as Error)?.message ?? e);
  }
  const mode = transport();

  return (
    <div className="space-y-10">
      <section className="grid gap-8 md:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Lock a campaign in a day, not nine.</h1>
          <p className="mt-3 max-w-prose text-stone-600">
            Upload the campaign roster. Every creator is invited at their standard fee, replies are read and negotiated
            within the approved maximum, anything outside the brief comes to you as an <b>ESCALATION</b>, and you get one{" "}
            <b>Creator outreach summary</b> when every invitation is accounted for.
          </p>
          <ul className="mt-5 space-y-1.5 text-sm text-stone-600">
            <li>• Never agrees above a creator&apos;s approved max. That rule lives in code, not in the AI.</li>
            <li>• Exclusivity and ad-usage requests are neither agreed nor refused; they go to you.</li>
            <li>• One counter, one clarification, one reminder. Opt-outs are never emailed again.</li>
            <li>• A broken roster sends nothing to creators and tells you exactly what&apos;s wrong.</li>
          </ul>
          <p className="mt-5 text-xs text-stone-500">
            Email mode: <b>{mode === "gmail" ? "live Gmail (real emails)" : "simulator (emails logged in the app only)"}</b>
          </p>
        </div>
        <UploadForm />
      </section>

      {dbError && <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">Database unavailable: {dbError}</p>}

      <section>
        <h2 className="mb-3 text-lg font-semibold">Campaigns</h2>
        {campaigns.length === 0 ? (
          <p className="text-sm text-stone-500">No campaigns yet. Upload a roster to start.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-left text-stone-500">
                <tr><th className="px-4 py-2">Uploaded</th><th className="px-4 py-2">File</th><th className="px-4 py-2">Ref</th><th className="px-4 py-2">Progress</th><th className="px-4 py-2">Confirmed</th><th className="px-4 py-2">Escalated</th><th className="px-4 py-2">Summary</th></tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id} className="border-t border-stone-100 hover:bg-stone-50">
                    <td className="px-4 py-2 whitespace-nowrap"><a className="text-emerald-700 underline-offset-2 hover:underline" href={`/campaigns/${c.id}`}>{new Date(c.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</a></td>
                    <td className="px-4 py-2">{c.file_name}</td>
                    <td className="px-4 py-2 font-mono text-xs">{c.ref}</td>
                    <td className="px-4 py-2">{c.resolved}/{c.total}</td>
                    <td className="px-4 py-2">{c.confirmed}</td>
                    <td className="px-4 py-2">{c.escalated}</td>
                    <td className="px-4 py-2">{c.summary_sent_at ? "Sent" : "Pending"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {rejections.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Rejected uploads</h2>
          <div className="space-y-2">
            {rejections.map((r) => (
              <details key={r.id} className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm">
                <summary className="cursor-pointer">
                  {new Date(r.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}: {r.file_name}: {r.errors.length} problem(s), nothing sent
                  {r.notified.length ? `, manager told (${r.notified.join(", ")})` : ""}
                </summary>
                <ul className="mt-2 list-disc pl-5 text-amber-900">{r.errors.map((e: string, i: number) => <li key={i}>{e}</li>)}</ul>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
