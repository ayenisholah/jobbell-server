import { createHash } from "node:crypto";
import { ImapFlow } from "imapflow";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import type { CollectedJob, Connector } from "@/lib/types";
import { textFromHtml } from "@/lib/connectors/helpers";

const permittedDomains = ["linkedin.com", "indeed.com", "wellfound.com", "jobright.ai", "remote.co", "weworkremotely.com"];
const jobUrlPattern = /https?:\/\/[^\s"'<>]+/gi;
const likelyJobUrl = /\b(job|jobs|career|position|opening|viewjob|jk=)\b/i;

function decodeQuotedPrintable(value: string) {
  return value.replace(/=\r?\n/g, "").replace(/=([A-F0-9]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function header(raw: string, name: string) {
  const match = raw.match(new RegExp(`^${name}:\\s*([^\\r\\n]*(?:\\r?\\n[ \\t][^\\r\\n]*)*)`, "im"));
  return match?.[1].replace(/\r?\n[ \t]+/g, " ").trim() ?? "";
}

export function parseAlertEmail(raw: string, receivedAt: Date): CollectedJob[] {
  const separator = raw.match(/\r?\n\r?\n/);
  const headerEnd = separator?.index ?? raw.length;
  const bodyStart = headerEnd + (separator?.[0].length ?? 0);
  const decoded = `${raw.slice(0, headerEnd)}\r\n\r\n${decodeQuotedPrintable(raw.slice(bodyStart))}`;
  const from = header(decoded, "from");
  const fromDomain = from.match(/@([a-z0-9.-]+)/i)?.[1]?.toLowerCase() ?? "";
  if (!permittedDomains.some((domain) => fromDomain === domain || fromDomain.endsWith(`.${domain}`))) return [];
  const authentication = header(decoded, "authentication-results");
  if (authentication && /\b(?:spf|dkim)=fail\b/i.test(authentication)) return [];

  const subject = header(decoded, "subject") || "Job alert";
  const body = textFromHtml(decoded.slice(decoded.search(/\r?\n\r?\n/) + 2));
  const urls = [...new Set((decoded.match(jobUrlPattern) ?? []).map((url) => url.replace(/&amp;/g, "&").replace(/[)>.,]+$/, "")))]
    .filter((url) => likelyJobUrl.test(url))
    .slice(0, 30);
  const company = subject.match(/\bat\s+(.+?)(?:\s+[|—-]|$)/i)?.[1]?.trim() ?? fromDomain.split(".")[0] ?? "Unknown";
  const title = subject
    .replace(/^(?:new\s+)?job(?:s)?(?:\s+alert)?[:\s-]*/i, "")
    .replace(/\s+at\s+.+$/i, "")
    .trim() || "New matching job";
  const startupSignal = /wellfound/i.test(fromDomain);
  const companyCountry = /\b(?:us|u\.s\.|united states)[- ]based (?:company|employer)|headquartered in (?:the )?(?:us|u\.s\.|united states)\b/i.test(body) ? "US" : null;
  const employeeMatch = body.match(/\b(\d{1,4})\s*(?:-|–|to)\s*(\d{1,5})\s+employees?\b/i);

  return urls.map((url, index) => ({
    externalId: createHash("sha256").update(`${header(decoded, "message-id")}:${url}`).digest("hex"),
    sourceUrl: url,
    title: index === 0 ? title : `${title} (${index + 1})`,
    company,
    companyCountry,
    companySizeMin: employeeMatch ? Number(employeeMatch[1]) : null,
    companySizeMax: employeeMatch ? Number(employeeMatch[2]) : null,
    startupSignal,
    location: body.match(/\b(?:remote|location)[:\s—-]+([^|\n]{2,80})/i)?.[1]?.trim() ?? "Remote",
    description: body.slice(0, 10_000),
    applyUrl: url,
    publishedAt: receivedAt,
    timestampConfidence: "EMAIL_RECEIVED",
  }));
}

export const emailConnector: Connector = {
  async collect(_config, since) {
    const settings = env();
    if (!settings.IMAP_USER || !settings.IMAP_PASSWORD) return [];
    const client = new ImapFlow({
      host: settings.IMAP_HOST,
      port: settings.IMAP_PORT,
      secure: settings.IMAP_SECURE,
      auth: { user: settings.IMAP_USER, pass: settings.IMAP_PASSWORD },
      logger: false,
    });
    const jobs: CollectedJob[] = [];
    await client.connect();
    try {
      const lock = await client.getMailboxLock(settings.IMAP_MAILBOX);
      try {
        const range = { since };
        for await (const message of client.fetch(range, { source: true, envelope: true, internalDate: true })) {
          if (!message.source) continue;
          const raw = message.source.toString();
          const receivedAt = message.internalDate instanceof Date
            ? message.internalDate
            : new Date(message.internalDate ?? Date.now());
          const messageId = message.envelope?.messageId ?? header(raw, "message-id") ?? `${message.uid}:${receivedAt.toISOString()}`;
          const messageHash = createHash("sha256").update(messageId).digest("hex");
          if (await db.processedEmail.findUnique({ where: { messageHash } })) continue;
          jobs.push(...parseAlertEmail(raw, receivedAt));
          const sender = message.envelope?.from?.[0]?.address ?? header(raw, "from");
          await db.processedEmail.create({ data: { messageHash, sender: sender.slice(0, 320), receivedAt } });
        }
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => undefined);
    }
    return jobs;
  },
};
