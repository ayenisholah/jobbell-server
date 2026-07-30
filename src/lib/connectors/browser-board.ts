import { createHash } from "node:crypto";
import type { SourceKind } from "@prisma/client";
import { sharedBrowser } from "@/lib/browser-session";
import type { CollectedJob, Connector, SourceConfig } from "@/lib/types";

type BrowserSourceKind =
  | "LINKEDIN_BROWSER"
  | "INDEED_BROWSER"
  | "WELLFOUND_BROWSER"
  | "JOBRIGHT_BROWSER"
  | "REMOTE_CO_BROWSER";

export type BrowserListing = {
  title: string;
  company: string;
  location: string;
  description: string;
  applyUrl: string;
  publishedText?: string;
};

type BoardDefinition = {
  label: string;
  hosts: string[];
  jobHref: RegExp;
  startupSignal?: boolean;
};

const definitions: Record<BrowserSourceKind, BoardDefinition> = {
  LINKEDIN_BROWSER: {
    label: "LinkedIn",
    hosts: ["linkedin.com", "www.linkedin.com"],
    jobHref: /\/jobs\/view\//i,
  },
  INDEED_BROWSER: {
    label: "Indeed",
    hosts: ["indeed.com", "www.indeed.com"],
    jobHref: /(?:\/viewjob|[?&]jk=)/i,
  },
  WELLFOUND_BROWSER: {
    label: "Wellfound",
    hosts: ["wellfound.com", "www.wellfound.com"],
    jobHref: /\/jobs\//i,
    startupSignal: true,
  },
  JOBRIGHT_BROWSER: {
    label: "Jobright",
    hosts: ["jobright.ai", "www.jobright.ai"],
    jobHref: /^https:\/\/(?:www\.)?jobright\.ai\/jobs\/info\/[a-z0-9_-]+\/?(?:[?#].*)?$/i,
  },
  REMOTE_CO_BROWSER: {
    label: "Remote.co",
    hosts: ["remote.co", "www.remote.co"],
    jobHref: /\/job-details\/|\/remote-jobs\//i,
  },
};

const authMarkers = [
  "sign in to continue",
  "log in to continue",
  "join now",
  "please sign in",
  "session has expired",
];
const challengeMarkers = [
  "additional verification required",
  "checking if the site connection is secure",
  "security verification",
  "verify you are human",
  "unusual activity",
  "complete the security check",
  "captcha",
  "checkpoint",
  "access denied",
  "you don't have permission to access",
];

export class BrowserBoardError extends Error {
  constructor(
    public readonly code: "AUTH_REQUIRED" | "CHALLENGE" | "INVALID_SEARCH" | "MARKUP_CHANGED",
    message: string,
  ) {
    super(message);
    this.name = "BrowserBoardError";
  }
}

function sourceKind(kind: SourceKind): BrowserSourceKind {
  if (kind in definitions) return kind as BrowserSourceKind;
  throw new Error(`Source ${kind} is not an authenticated browser board`);
}

export function validateSavedSearchUrl(kind: BrowserSourceKind, value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BrowserBoardError("INVALID_SEARCH", "Saved search URL is invalid");
  }
  const definition = definitions[kind];
  if (url.protocol !== "https:" || !definition.hosts.includes(url.hostname.toLowerCase())) {
    throw new BrowserBoardError("INVALID_SEARCH", `${definition.label} saved search must use an approved HTTPS host`);
  }
  return url.toString();
}

function publishedAt(text: string, now: Date) {
  const normalized = text.toLowerCase();
  const match = normalized.match(/(\d+)\s*(minute|min|hour|hr|day|d)s?\s+ago/);
  if (match) {
    const amount = Number(match[1]);
    const unit = match[2];
    const multiplier = unit.startsWith("min") ? 60_000 : unit.startsWith("h") ? 3_600_000 : 86_400_000;
    return new Date(now.getTime() - amount * multiplier);
  }
  const absolute = new Date(text);
  return Number.isNaN(absolute.getTime()) ? null : absolute;
}

const jobrightMenuLabels = /^(?:jobs?|resume|profile|recommended|liked\d*|applied\d*|external\d*|apply now|match score)$/i;

export function canonicalJobrightUrl(value: string, sourceUrl = "https://jobright.ai/jobs") {
  try {
    const url = new URL(value, sourceUrl);
    if (
      url.protocol !== "https:"
      || !["jobright.ai", "www.jobright.ai"].includes(url.hostname.toLowerCase())
      || url.username
      || url.password
      || url.port
      || !/^\/jobs\/info\/[a-z0-9_-]+\/?$/i.test(url.pathname)
    ) return null;
    url.hostname = "jobright.ai";
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function credibleJobrightField(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length >= 2
    && normalized.length <= 300
    && /[a-z]/i.test(normalized)
    && !jobrightMenuLabels.test(normalized)
    && !/^(?:unknown|undefined|null|0+|recommendedliked\d*applied\d*external\d*)$/i.test(normalized);
}

export function jobrightHasNoJobs(bodyText: string) {
  return [
    /\bno jobs found\b/i,
    /\bno matching jobs\b/i,
    /\bwe (?:could not|couldn't) find any jobs\b/i,
    /\bno results found\b/i,
    /\btry adjusting your (?:search|filters)\b/i,
  ].some((pattern) => pattern.test(bodyText));
}

export function extractJobrightListings(root: ParentNode = document): BrowserListing[] {
  // Keep this function self-contained: Puppeteer serializes it into the page.
  const credible = (value: string) => {
    const normalized = value.replace(/\s+/g, " ").trim();
    return normalized.length >= 2
      && normalized.length <= 300
      && /[a-z]/i.test(normalized)
      && !/^(?:jobs?|resume|profile|recommended|liked\d*|applied\d*|external\d*|apply now|match score)$/i.test(normalized)
      && !/^(?:unknown|undefined|null|0+|recommendedliked\d*applied\d*external\d*)$/i.test(normalized);
  };
  const read = (element: Element | null) => {
    if (!element) return "";
    const visible = "innerText" in element ? (element as HTMLElement).innerText : "";
    return (visible || element.textContent || "").replace(/\s+/g, " ").trim();
  };
  const selectorText = (card: Element, selectors: string) => read(card.querySelector(selectors));
  const results: BrowserListing[] = [];
  const seen = new Set<string>();

  for (const anchor of root.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    let url: URL;
    try {
      url = new URL(anchor.href, "https://jobright.ai/jobs");
    } catch {
      continue;
    }
    if (
      url.protocol !== "https:"
      || !["jobright.ai", "www.jobright.ai"].includes(url.hostname.toLowerCase())
      || url.username
      || url.password
      || url.port
      || !/^\/jobs\/info\/[a-z0-9_-]+\/?$/i.test(url.pathname)
    ) continue;
    url.hostname = "jobright.ai";
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    const applyUrl = url.toString();
    if (seen.has(applyUrl)) continue;

    const card = anchor.closest(
      "li, article, [data-job-id], [data-testid*='job'], [class*='job-card'], [class*='jobCard'], [class*='JobCard']",
    ) ?? anchor.parentElement;
    if (!card) continue;
    const cardText = read(card);
    const title = selectorText(card,
      "[data-testid*='title'], [class*='job-title'], [class*='jobTitle'], [class*='JobTitle'], h1, h2, h3")
      || anchor.getAttribute("aria-label")?.trim()
      || anchor.getAttribute("title")?.trim()
      || read(anchor);
    const company = selectorText(card,
      "[data-testid*='company'], [class*='company-name'], [class*='companyName'], [class*='CompanyName'], [class~='company']");
    const location = selectorText(card,
      "[data-testid*='location'], [class*='job-location'], [class*='jobLocation'], [class*='JobLocation'], [class*='location']");
    const timeElement = card.querySelector("time");
    const publishedText = timeElement?.getAttribute("datetime")
      || read(timeElement)
      || cardText.match(/\b(?:just now|\d+\s*(?:minute|min|hour|hr|day|d)s?\s+ago)\b/i)?.[0]
      || "";

    if (!credible(title) || !credible(company)) continue;
    seen.add(applyUrl);
    results.push({
      title,
      company,
      location,
      description: cardText,
      applyUrl,
      publishedText,
    });
  }
  return results;
}

export function listingsToJobs(
  kind: BrowserSourceKind,
  listings: BrowserListing[],
  sourceUrl: string,
  now = new Date(),
): CollectedJob[] {
  const definition = definitions[kind];
  const unique = new Map<string, CollectedJob>();
  for (const listing of listings) {
    const title = listing.title.trim().slice(0, 300);
    const company = listing.company.trim().slice(0, 160);
    const applyUrl = listing.applyUrl.trim();
    if (!title || !applyUrl) continue;
    let canonical: string;
    if (kind === "JOBRIGHT_BROWSER") {
      const strictUrl = canonicalJobrightUrl(applyUrl, sourceUrl);
      if (!strictUrl || !credibleJobrightField(title) || !credibleJobrightField(company)) continue;
      canonical = strictUrl;
    } else {
      if (!definition.jobHref.test(applyUrl)) continue;
      try {
        canonical = new URL(applyUrl, sourceUrl).toString();
      } catch {
        continue;
      }
    }
    const id = createHash("sha256").update(canonical).digest("hex");
    if (unique.has(id)) continue;
    unique.set(id, {
      externalId: id,
      sourceUrl,
      title,
      company: company || "Unknown",
      location: listing.location.trim().slice(0, 500) || "Remote",
      description: `${listing.title}\n${listing.company}\n${listing.location}\n${listing.description}`.trim().slice(0, 30_000),
      applyUrl: canonical,
      publishedAt: listing.publishedText ? publishedAt(listing.publishedText, now) : null,
      timestampConfidence: listing.publishedText && publishedAt(listing.publishedText, now) ? "EXACT" : "FIRST_SEEN",
      startupSignal: definition.startupSignal,
    });
  }
  return [...unique.values()];
}

export function browserPageState(url: string, bodyText: string) {
  const value = `${url}\n${bodyText}`.toLowerCase();
  if (challengeMarkers.some((marker) => value.includes(marker))) return "CHALLENGE" as const;
  if (/\/(?:login|signin|checkpoint|authwall)(?:\/|[?#]|$)/i.test(url)
    || authMarkers.some((marker) => value.includes(marker))) return "AUTH_REQUIRED" as const;
  return null;
}

export function browserBoardConnector(kind: SourceKind): Connector {
  const browserKind = sourceKind(kind);
  const definition = definitions[browserKind];
  return {
    async collect(config: SourceConfig) {
      if (!config.savedSearchUrl) throw new BrowserBoardError("INVALID_SEARCH", "Saved search URL is required");
      const savedSearchUrl = validateSavedSearchUrl(browserKind, config.savedSearchUrl);
      const browser = await sharedBrowser();
      const page = await browser.newPage();
      try {
        await page.setViewport({ width: 1440, height: 1000 });
        await page.goto(savedSearchUrl, { waitUntil: "domcontentloaded", timeout: 45_000 });
        if (browserKind === "JOBRIGHT_BROWSER") {
          await page.waitForFunction(() => {
            const hasListing = [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].some((anchor) => {
              try {
                const url = new URL(anchor.href);
                return url.protocol === "https:"
                  && ["jobright.ai", "www.jobright.ai"].includes(url.hostname.toLowerCase())
                  && /^\/jobs\/info\/[a-z0-9_-]+\/?$/i.test(url.pathname);
              } catch {
                return false;
              }
            });
            const text = document.body?.innerText ?? "";
            const hasEmptyState = [
              /\bno jobs found\b/i,
              /\bno matching jobs\b/i,
              /\bwe (?:could not|couldn't) find any jobs\b/i,
              /\bno results found\b/i,
              /\btry adjusting your (?:search|filters)\b/i,
            ].some((pattern) => pattern.test(text));
            return hasListing || hasEmptyState;
          }, { timeout: 15_000 }).catch(() => undefined);
        } else {
          await new Promise((resolve) => setTimeout(resolve, 2_000));
        }
        const state = browserPageState(page.url(), await page.locator("body").map((body) => body.innerText).wait());
        if (state) {
          throw new BrowserBoardError(state, `${definition.label} requires manual login or verification`);
        }
        if (browserKind === "JOBRIGHT_BROWSER") {
          const listings = await page.evaluate(extractJobrightListings);
          const jobs = listingsToJobs(browserKind, listings, savedSearchUrl);
          if (jobs.length) return jobs;
          const bodyText = await page.locator("body").map((body) => body.innerText).wait();
          if (jobrightHasNoJobs(bodyText)) return [];
          throw new BrowserBoardError("MARKUP_CHANGED", "Jobright listings could not be recognized");
        }
        const pattern = definition.jobHref.source;
        const flags = definition.jobHref.flags;
        const listings = await page.evaluate(({ pattern, flags }) => {
          const hrefPattern = new RegExp(pattern, flags);
          const anchors = [...document.querySelectorAll<HTMLAnchorElement>("a[href]")]
            .filter((anchor) => hrefPattern.test(anchor.href))
            .slice(0, 80);
          return anchors.map((anchor) => {
            const card = anchor.closest("li, article, [data-job-id], [data-testid*='job'], .job_seen_beacon, .job-card-container")
              ?? anchor.parentElement;
            const lines = (card?.textContent ?? anchor.textContent ?? "")
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean);
            const title = anchor.getAttribute("aria-label")?.trim()
              ?? anchor.getAttribute("title")?.trim()
              ?? anchor.textContent?.trim()
              ?? lines[0]
              ?? "";
            const time = card?.querySelector("time")?.getAttribute("datetime")
              ?? card?.querySelector("time")?.textContent?.trim()
              ?? lines.find((line) => /\b(?:minute|min|hour|hr|day|d)s?\s+ago\b/i.test(line))
              ?? "";
            const remaining = lines.filter((line) => line !== title && line !== time);
            return {
              title,
              company: remaining[0] ?? "",
              location: remaining.find((line) => /\b(remote|worldwide|anywhere|hybrid|united states|usa|us)\b/i.test(line)) ?? "",
              description: remaining.join("\n"),
              applyUrl: anchor.href,
              publishedText: time,
            };
          });
        }, { pattern, flags });
        const jobs = listingsToJobs(browserKind, listings, savedSearchUrl);
        const hasJobLinks = await page.evaluate(({ pattern, flags }) =>
          [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].some((anchor) => new RegExp(pattern, flags).test(anchor.href)),
        { pattern, flags });
        if (!jobs.length && hasJobLinks) {
          throw new BrowserBoardError("MARKUP_CHANGED", `${definition.label} job cards could not be parsed`);
        }
        return jobs;
      } finally {
        await page.close().catch(() => undefined);
      }
    },
  };
}

export const authenticatedBoardDefinitions = definitions;
