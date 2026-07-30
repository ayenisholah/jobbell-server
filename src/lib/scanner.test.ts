import { describe, expect, it } from "vitest";
import { shouldNotify, sourceIntervalSeconds } from "@/lib/scanner";
import type { CollectedJob } from "@/lib/types";

function job(publishedAt: Date | null): CollectedJob {
  return {
    externalId: "job-1",
    sourceUrl: "https://example.test/jobs/1",
    title: "Full Stack AI Engineer",
    company: "Acme",
    location: "Remote worldwide",
    description: "Remote worldwide Full Stack AI role",
    applyUrl: "https://example.test/jobs/1",
    publishedAt,
    timestampConfidence: publishedAt ? "EXACT" : "FIRST_SEEN",
  };
}

describe("source scheduling and notification freshness", () => {
  it("allows ten-minute source intervals but clamps faster requests", () => {
    expect(sourceIntervalSeconds({ intervalSeconds: 600 })).toBe(600);
    expect(sourceIntervalSeconds({ intervalSeconds: 30 })).toBe(600);
    expect(sourceIntervalSeconds({ intervalSeconds: 1_200 })).toBe(1_200);
  });

  it("alerts every new job after baseline and only fresh jobs during the first scan", () => {
    const freshAfter = new Date("2026-07-30T11:00:00Z");
    expect(shouldNotify(job(new Date("2026-07-30T11:59:00Z")), true, true, freshAfter)).toBe(true);
    expect(shouldNotify(job(new Date("2026-07-30T11:00:00Z")), true, true, freshAfter)).toBe(true);
    expect(shouldNotify(job(new Date("2026-07-30T10:59:59Z")), true, true, freshAfter)).toBe(true);
    expect(shouldNotify(job(new Date("2026-07-30T10:59:59Z")), false, true, freshAfter)).toBe(false);
    expect(shouldNotify(job(null), true, true, freshAfter)).toBe(true);
    expect(shouldNotify(job(null), false, true, freshAfter)).toBe(true);
    expect(shouldNotify(job(null), true, false, freshAfter)).toBe(false);
  });
});
