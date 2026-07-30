import { env } from "@/lib/env";

type TelegramResponse<T> = {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
};

export type TelegramUser = {
  id: number;
  first_name?: string;
  username?: string;
};

export type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    chat: { id: number; type: string };
    from?: TelegramUser;
  };
};

export function escapeTelegramHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function telegram<T>(
  method: string,
  body: Record<string, unknown>,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${env().TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs ?? 15_000)])
      : AbortSignal.timeout(options.timeoutMs ?? 15_000),
  });
  const data = await response.json() as TelegramResponse<T>;
  if (!response.ok || !data.ok || data.result === undefined) {
    const error = new Error(data.description ?? `Telegram request failed (${response.status})`);
    Object.assign(error, { status: data.error_code ?? response.status });
    throw error;
  }
  return data.result;
}

export async function sendTelegramMessage(chatId: string, text: string) {
  return telegram("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
}

export function telegramErrorStatus(error: unknown) {
  return typeof error === "object"
    && error !== null
    && "status" in error
    && typeof error.status === "number"
    ? error.status
    : null;
}

type DigestJob = {
  id: string;
  title: string;
  applyUrl: string;
  location: string;
  timestampConfidence: string;
  publishedAt: Date | null;
  stackTags: string[];
  company: { displayName: string; sizeMin: number | null; sizeMax: number | null };
  sources: { source: { name: string } }[];
};

function formatSize(job: DigestJob) {
  const { sizeMin, sizeMax } = job.company;
  if (sizeMin !== null && sizeMax !== null) return `${sizeMin}–${sizeMax} employees`;
  return "startup size signal";
}

export function formatJobBlock(job: DigestJob, now = new Date()) {
  const time = job.publishedAt
    ? `${Math.max(0, Math.round((now.getTime() - job.publishedAt.getTime()) / 60_000))}m ago`
    : "newly discovered";
  const confidence = job.timestampConfidence === "EXACT" ? "" : " · time not supplied";
  const source = job.sources.map((entry) => entry.source.name).join(", ");
  return [
    `<b>${escapeTelegramHtml(job.title)}</b>`,
    `${escapeTelegramHtml(job.company.displayName)} · ${escapeTelegramHtml(formatSize(job))}`,
    `${escapeTelegramHtml(job.location)} · ${escapeTelegramHtml(job.stackTags.join(" + "))}`,
    `${escapeTelegramHtml(source)} · ${escapeTelegramHtml(time)}${confidence}`,
    `<a href="${escapeTelegramHtml(job.applyUrl)}">Apply directly</a>`,
  ].join("\n");
}

export function buildDigestChunks(jobs: DigestJob[], maxLength = 4000, now = new Date()) {
  const chunks: { text: string; jobIds: string[] }[] = [];
  let body = `<b>🔔 JobBell — ${jobs.length} new match${jobs.length === 1 ? "" : "es"}</b>`;
  let jobIds: string[] = [];
  for (const job of jobs) {
    const block = `\n\n${formatJobBlock(job, now)}`;
    if (body.length + block.length > maxLength && jobIds.length) {
      chunks.push({ text: body, jobIds });
      body = "<b>🔔 JobBell — continued</b>";
      jobIds = [];
    }
    body += block.slice(0, maxLength - body.length);
    jobIds.push(job.id);
  }
  if (jobIds.length) chunks.push({ text: body, jobIds });
  return chunks.map((chunk, index) => ({
    ...chunk,
    text: chunks.length > 1
      ? chunk.text.replace("</b>", ` (${index + 1}/${chunks.length})</b>`)
      : chunk.text,
  }));
}
