import { after } from "next/server";
import { maybeAutoTick } from "@/lib/service";
import { NextRequest, NextResponse } from "next/server";
import { createCampaign, listCampaigns, listRejections, withLock } from "@/lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Upload a roster. Accepts:
 *  - multipart/form-data with the .xlsx in any file field (usually "file")
 *  - a raw .xlsx body (Content-Type application/octet-stream or the xlsx MIME type)
 * 201 = campaign started, 422 = roster rejected (nothing sent to creators), 400 = no file.
 */
export async function POST(req: NextRequest) {
  try {
    const ct = req.headers.get("content-type") || "";
    let buf: ArrayBuffer | null = null;
    let name = "roster.xlsx";

    if (ct.includes("multipart/form-data")) {
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return NextResponse.json({ ok: false, errors: ["The upload could not be read. Send the roster as multipart/form-data with the .xlsx in a field named \"file\"."] }, { status: 400 });
      }
      const file = (form.get("file") as File | null) ?? ([...form.values()].find((v) => typeof v === "object" && "arrayBuffer" in v) as File | undefined) ?? null;
      if (!file || typeof file === "string") {
        return NextResponse.json({ ok: false, errors: ["No file was uploaded. Attach the roster .xlsx in a field named \"file\"."] }, { status: 400 });
      }
      name = file.name || name;
      buf = await file.arrayBuffer();
    } else {
      buf = await req.arrayBuffer();
      name = req.headers.get("x-file-name") || name;
    }

    if (!buf || buf.byteLength === 0) {
      return NextResponse.json({ ok: false, errors: ["The uploaded file is empty."] }, { status: 400 });
    }
    if (buf.byteLength > MAX_BYTES) {
      return NextResponse.json({ ok: false, errors: ["The file is larger than 5 MB. Upload the roster template only."] }, { status: 413 });
    }

    // Hold the scheduler lock while invites go out so a parallel tick can't double-send.
    const result = (await withLock(() => createCampaign(name, buf!), 30_000)) ?? (await createCampaign(name, buf));
    const { status, ...body } = result;
    return NextResponse.json(body, { status });
  } catch (e) {
    console.error("upload failed", e);
    return NextResponse.json(
      { ok: false, errors: ["Something went wrong on our side while processing the roster. No emails were sent for it. Please try again."], detail: String((e as Error)?.message ?? e).slice(0, 200) },
      { status: 500 },
    );
  }
}

export async function GET() {
  after(maybeAutoTick);
  try {
    const [campaigns, rejections] = await Promise.all([listCampaigns(), listRejections()]);
    return NextResponse.json({ campaigns, rejections });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message ?? e) }, { status: 503 });
  }
}
