import type { CollectedJob, Connector } from "@/lib/types";
import { configuredCompany } from "@/lib/connectors/helpers";

type LeverJob = {
  id: string;
  text: string;
  categories?: { location?: string; allLocations?: string[] };
  country?: string | null;
  descriptionPlain?: string;
  hostedUrl: string;
  applyUrl?: string;
};

export const leverConnector: Connector = {
  async collect(config) {
    if (!config.site) throw new Error("Lever source requires config.site");
    const url = `https://api.lever.co/v0/postings/${encodeURIComponent(config.site)}?mode=json`;
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Lever returned HTTP ${response.status}`);
    const jobs = await response.json() as LeverJob[];
    const company = configuredCompany(config, config.site);
    return jobs.map((job): CollectedJob => ({
      externalId: job.id,
      sourceUrl: job.hostedUrl,
      title: job.text,
      ...company,
      companyCountry: company.companyCountry ?? job.country ?? null,
      location: job.categories?.allLocations?.join(", ") || job.categories?.location || "Unspecified",
      description: job.descriptionPlain ?? "",
      applyUrl: job.applyUrl ?? job.hostedUrl,
      publishedAt: null,
      timestampConfidence: "FIRST_SEEN",
    }));
  },
};
