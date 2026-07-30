import { createHash } from "node:crypto";

const trackingKeys = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gh_src", "source", "ref"]);

export function canonicalUrl(value: string) {
  try {
    const url = new URL(value);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (trackingKeys.has(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.hostname = url.hostname.toLowerCase();
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString();
  } catch {
    return value.trim();
  }
}

export function normalizeText(value: string) {
  return value.toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9]+/g, " ").trim();
}

export function jobFingerprint(input: { company: string; title: string; location: string; applyUrl: string }) {
  const url = canonicalUrl(input.applyUrl);
  const basis = /^https?:/.test(url)
    ? url
    : [input.company, input.title, input.location].map(normalizeText).join(":");
  return createHash("sha256").update(basis).digest("hex");
}

export function normalizedJobLocation(value: string) {
  const normalized = normalizeText(value)
    .replace(/\b(?:united states of america|united states|u s a|usa)\b/g, "us")
    .replace(/\b(?:anywhere in the world|work from anywhere|global|worldwide)\b/g, "worldwide")
    .replace(/\b(?:fully remote|remote first|remote)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return normalized || "remote";
}

export function jobDedupeKey(input: { company: string; title: string; location: string }) {
  const basis = [
    normalizeText(input.company),
    normalizeText(input.title),
    normalizedJobLocation(input.location),
  ].join(":");
  return createHash("sha256").update(basis).digest("hex");
}
