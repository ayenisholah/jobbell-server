import type { CollectedJob, Connector } from "@/lib/types";
import { configuredCompany, textFromHtml } from "@/lib/connectors/helpers";

type GreenhouseJob = {
  id: number;
  title: string;
  updated_at?: string;
  absolute_url: string;
  content?: string;
  location?: { name?: string };
};

export const greenhouseConnector: Connector = {
  async collect(config) {
    if (!config.boardToken) throw new Error("Greenhouse source requires config.boardToken");
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(config.boardToken)}/jobs?content=true`;
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Greenhouse returned HTTP ${response.status}`);
    const data = await response.json() as { jobs?: GreenhouseJob[] };
    const company = configuredCompany(config, config.boardToken);
    return (data.jobs ?? []).map((job): CollectedJob => ({
      externalId: String(job.id),
      sourceUrl: job.absolute_url,
      title: job.title,
      ...company,
      location: job.location?.name ?? "Unspecified",
      description: textFromHtml(job.content ?? ""),
      applyUrl: job.absolute_url,
      publishedAt: null,
      timestampConfidence: "FIRST_SEEN",
    }));
  },
};
