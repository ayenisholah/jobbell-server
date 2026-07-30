import type { CollectedJob, Connector } from "@/lib/types";
import { safeDate, textFromHtml } from "@/lib/connectors/helpers";

type RemoteOkJob = {
  id?: string | number;
  position?: string;
  company?: string;
  location?: string;
  description?: string;
  url?: string;
  date?: string;
  epoch?: number;
  tags?: string[];
};

export const remoteOkConnector: Connector = {
  async collect(config, since) {
    const url = config.url ?? "https://remoteok.com/api";
    const response = await fetch(url, {
      signal: AbortSignal.timeout(30_000),
      headers: { "user-agent": "JobBellServer/1.0" },
    });
    if (!response.ok) throw new Error(`Remote OK returned HTTP ${response.status}`);
    const data = await response.json() as RemoteOkJob[];
    return data.flatMap((job): CollectedJob[] => {
      if (!job.id || !job.position || !job.company || !job.url) return [];
      const publishedAt = safeDate(job.date ?? (job.epoch ? new Date(job.epoch * 1000).toISOString() : null));
      if (publishedAt && publishedAt < since) return [];
      const tags = job.tags?.join(", ") ?? "";
      return [{
        externalId: String(job.id),
        sourceUrl: job.url,
        title: job.position,
        company: job.company,
        location: job.location || "Remote",
        description: `${textFromHtml(job.description ?? "")}\n${tags}`.trim(),
        applyUrl: job.url,
        publishedAt,
        timestampConfidence: publishedAt ? "EXACT" : "FIRST_SEEN",
      }];
    });
  },
};
