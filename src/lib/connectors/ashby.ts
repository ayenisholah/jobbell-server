import type { CollectedJob, Connector } from "@/lib/types";
import { configuredCompany, textFromHtml } from "@/lib/connectors/helpers";

type AshbyJob = {
  id?: string;
  title?: string;
  location?: string;
  descriptionHtml?: string;
  descriptionPlain?: string;
  jobUrl?: string;
  applyUrl?: string;
  publishedAt?: string;
};

export const ashbyConnector: Connector = {
  async collect(config) {
    if (!config.boardToken) throw new Error("Ashby source requires config.boardToken");
    const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(config.boardToken)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Ashby returned HTTP ${response.status}`);
    const data = await response.json() as { jobs?: AshbyJob[] };
    const company = configuredCompany(config, config.boardToken);
    return (data.jobs ?? []).flatMap((job): CollectedJob[] => {
      if (!job.id || !job.title || !(job.applyUrl || job.jobUrl)) return [];
      const publishedAt = job.publishedAt ? new Date(job.publishedAt) : null;
      return [{
        externalId: job.id,
        sourceUrl: job.jobUrl ?? job.applyUrl!,
        title: job.title,
        ...company,
        location: job.location ?? "Unspecified",
        description: job.descriptionPlain ?? textFromHtml(job.descriptionHtml ?? ""),
        applyUrl: job.applyUrl ?? job.jobUrl!,
        publishedAt: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
        timestampConfidence: publishedAt && !Number.isNaN(publishedAt.getTime()) ? "EXACT" : "FIRST_SEEN",
      }];
    });
  },
};
