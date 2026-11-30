/**
 * Email transport. "gmail" = real SMTP send + IMAP read on one Gmail account
 * (GMAIL_USER + GMAIL_APP_PASSWORD). Without those it runs as "sim": nothing
 * leaves the app, every email is still logged and replies come in through
 * POST /api/simulate/reply. The rest of the app does not know which is active.
 */
import nodemailer, { type Transporter } from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";

export type Transport = "gmail" | "sim";

export function transport(): Transport {
  return process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD && process.env.EMAIL_MODE !== "sim" ? "gmail" : "sim";
}

export function fromAddress(): string {
  return (process.env.GMAIL_USER || "outreach@glowleaf.sim").toLowerCase();
}

let _smtp: Transporter | null = null;
function smtp() {
  if (!_smtp) {
    _smtp = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });
  }
  return _smtp;
}

export interface OutMail {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string | null;
}

export function isReservedTestAddress(addr: string): boolean {
  const domain = addr.toLowerCase().trim().split("@")[1] ?? "";
  return /^(.+\.)?example\.(com|org|net)$/.test(domain) || /\.(test|example|invalid|localhost)$/.test(domain);
}

/** Sends one email. Returns its Message-ID. Throws on failure (caller applies the retry table). */
export async function sendMail(m: OutMail): Promise<{ messageId: string; transport: Transport }> {
  // Reserved test domains (RFC 2606: example.com, *.test, ...) can never receive mail, so they are
  // always simulated: a real send would only bounce and wrongly mark the creator NO_RESPONSE.
  const t: Transport = isReservedTestAddress(m.to) ? "sim" : transport();
  if (t === "sim") {
    return { messageId: `<sim-${crypto.randomUUID()}@glowleaf.sim>`, transport: t };
  }
  const info = await smtp().sendMail({
    from: { name: process.env.SENDER_NAME || "Glowleaf Creator Partnerships", address: process.env.GMAIL_USER! },
    to: m.to,
    subject: m.subject,
    text: m.body,
    ...(m.inReplyTo ? { inReplyTo: m.inReplyTo, references: [m.inReplyTo] } : {}),
  });
  return { messageId: info.messageId, transport: t };
}

export interface InMail {
  uid: number;
  messageId: string;
  from: string;
  subject: string;
  text: string;
  inReplyTo: string | null;
  references: string[];
  date: Date;
}

/** Strips quoted history so only the creator's new words are read. */
export function newText(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*>/.test(l)) continue;
    if (/^On .{5,200}wrote:\s*$/i.test(l.trim())) break;
    if (/^On .{5,200}$/i.test(l.trim()) && /wrote:\s*$/i.test((lines[i + 1] || "").trim())) break;
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(l.trim())) break;
    if (/^_{5,}$/.test(l.trim())) break;
    if (/^From:\s.+/i.test(l.trim()) && out.length > 0) break;
    out.push(l);
  }
  return out.join("\n").trim();
}

/** Reads unread inbox mail. Marks each message seen only after `handle` succeeds. */
/**
 * Only Glowleaf mail is opened: unread messages whose subject carries an invite ID, bounce
 * notices, or mail from a creator we are still waiting on. Anything else in the inbox
 * (e.g. a personal or school account) is never fetched, logged or marked read.
 */
export async function readInbox(
  handle: (m: InMail) => Promise<void>,
  opts: { senders?: string[]; limit?: number } = {},
): Promise<{ read: number; failed: number }> {
  const limit = opts.limit ?? 40;
  if (transport() !== "gmail") return { read: 0, failed: 0 };
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: process.env.GMAIL_USER!, pass: process.env.GMAIL_APP_PASSWORD! },
    logger: false,
  });
  let read = 0, failed = 0;
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  try {
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    const senders = [...new Set((opts.senders ?? []).map((x) => x.toLowerCase()).filter(Boolean))].slice(0, 200);
    const or = [{ subject: "INV-" }, { from: "mailer-daemon" }, { from: "postmaster" }, ...senders.map((from) => ({ from }))];
    const uids = ((await client.search({ seen: false, since, or }, { uid: true })) || []).sort((a, b) => a - b).slice(0, limit);
    for (const uid of uids) {
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const p = await simpleParser(msg.source);
      const from = (p.from?.value?.[0]?.address || "").toLowerCase();
      const refs = Array.isArray(p.references) ? p.references : p.references ? [p.references] : [];
      try {
        await handle({
          uid,
          messageId: p.messageId || `<uid-${uid}@imap>`,
          from,
          subject: p.subject || "",
          text: p.text || "",
          inReplyTo: p.inReplyTo || null,
          references: refs,
          date: p.date || new Date(),
        });
        await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
        read++;
      } catch (e) {
        failed++;
        console.error("inbound handle failed", uid, e);
      }
    }
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
  return { read, failed };
}
