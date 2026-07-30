import { XMLParser } from "fast-xml-parser";
import type { CollectedJob, Connector } from "@/lib/types";
import { arrayOf, safeDate, textFromHtml } from "@/lib/connectors/helpers";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

export const wwrConnector: Connector = {
  async collect(config, since) {
    const url = config.url ?? "https://weworkremotely.com/remote-jobs.rss";
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "JobBellServer/1.0" } });
    if (!response.ok) throw new Error(`WWR returned HTTP ${response.status}`);
    const parsed = parser.parse(await response.text()) as {
      rss?: { channel?: { item?: Record<string, unknown> | Record<string, unknown>[] } };
    };
    return arrayOf(parsed.rss?.channel?.item).flatMap((item): CollectedJob[] => {
      const link = String(item.link ?? item.guid ?? "");
      const publishedAt = safeDate(item.pubDate);
      if (!link || (publishedAt && publishedAt < since)) return [];
      const titleText = String(item.title ?? "");
      const [companyPart, ...titleParts] = titleText.split(":");
      const company = titleParts.length ? companyPart.trim() : "Unknown";
      const title = titleParts.length ? titleParts.join(":").trim() : titleText.trim();
      const description = textFromHtml(String(item.description ?? item["content:encoded"] ?? ""));
      const region = String(item.region ?? item["wwr:region"] ?? "");
      return [{
        externalId: String(item.guid ?? link),
        sourceUrl: link,
        title,
        company,
        companyCountry: null,
        startupSignal: Boolean(config.startupFocused),
        location: region || "Remote",
        description,
        applyUrl: link,
        publishedAt,
        timestampConfidence: publishedAt ? "EXACT" : "FIRST_SEEN",
      }];
    });
  },
};
