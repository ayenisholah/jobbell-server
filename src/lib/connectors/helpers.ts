import type { CollectedJob, SourceConfig, TimestampConfidence } from "@/lib/types";

export function arrayOf<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

export function textFromHtml(value: string) {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, "\"")
    .replace(/\s+/g, " ")
    .trim();
}

export function safeDate(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number" && !(value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function configuredCompany(config: SourceConfig, fallback: string) {
  return {
    company: config.company ?? fallback,
    companyWebsite: config.companyWebsite ?? null,
    companyCountry: config.companyCountry ?? null,
    companySizeMin: config.companySizeMin ?? null,
    companySizeMax: config.companySizeMax ?? null,
    startupSignal: Boolean(config.startupFocused),
  };
}

export function timestamp(value: unknown): { publishedAt: Date | null; timestampConfidence: TimestampConfidence } {
  const date = safeDate(value);
  return date
    ? { publishedAt: date, timestampConfidence: "EXACT" }
    : { publishedAt: null, timestampConfidence: "FIRST_SEEN" };
}

export function validCollectedJob(job: CollectedJob) {
  return Boolean(job.externalId && job.title && job.company && job.applyUrl);
}
