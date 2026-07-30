import { describe, expect, it } from "vitest";
import { canonicalUrl, jobDedupeKey, jobFingerprint } from "@/lib/url";

describe("job URLs", () => {
  it("removes tracking parameters and fragments", () => {
    expect(canonicalUrl("https://EXAMPLE.com/job/1/?utm_source=x&foo=y#apply"))
      .toBe("https://example.com/job/1?foo=y");
  });

  it("deduplicates equivalent URLs", () => {
    const input = { company: "Acme", title: "Engineer", location: "Remote", applyUrl: "https://acme.test/jobs/1" };
    expect(jobFingerprint(input)).toBe(jobFingerprint({ ...input, applyUrl: "https://acme.test/jobs/1/?utm_source=x" }));
  });

  it("deduplicates matching company, title, and normalized location across boards", () => {
    const first = { company: "Acme, Inc.", title: "Senior Engineer", location: "Remote — United States" };
    const second = { company: "ACME INC", title: "Senior Engineer", location: "USA (Remote)" };
    expect(jobDedupeKey(first)).toBe(jobDedupeKey(second));
  });
});
