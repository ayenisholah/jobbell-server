import { describe, expect, it } from "vitest";
import { buildDigestChunks, formatJobBlock } from "@/lib/telegram";

const job = {
  id: "job-1",
  title: "Full Stack <AI> Engineer",
  applyUrl: "https://example.com/jobs/1?a=1&b=2",
  location: "Remote worldwide",
  timestampConfidence: "EXACT",
  publishedAt: new Date("2026-07-30T12:00:00Z"),
  stackTags: ["Full Stack", "AI"],
  company: { displayName: "Acme & Co", sizeMin: 10, sizeMax: 100 },
  sources: [{ source: { name: "Company careers" } }],
};

describe("Telegram digest", () => {
  it("escapes Telegram HTML", () => {
    const text = formatJobBlock(job, new Date("2026-07-30T12:30:00Z"));
    expect(text).toContain("Full Stack &lt;AI&gt;");
    expect(text).toContain("Acme &amp; Co");
    expect(text).toContain("a=1&amp;b=2");
  });

  it("splits oversized digests and retains job IDs", () => {
    const chunks = buildDigestChunks([job, { ...job, id: "job-2" }], 300);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flatMap((chunk) => chunk.jobIds)).toEqual(["job-1", "job-2"]);
  });
});
