import { describe, expect, it } from "vitest";
import { DEFAULT_JOB_POLICY } from "@/lib/job-policy";
import { evaluateJob } from "@/lib/matcher";
import type { CollectedJob, JobPolicyConfig } from "@/lib/types";

const base: CollectedJob = {
  externalId: "1",
  sourceUrl: "https://example.com/jobs/1",
  title: "Accountant",
  company: "LargeCo",
  companyCountry: null,
  companySizeMin: null,
  companySizeMax: null,
  location: "On-site — Lagos",
  description: "Maintain financial records.",
  applyUrl: "https://example.com/jobs/1",
  publishedAt: new Date("2026-07-30T12:00:00Z"),
  timestampConfidence: "EXACT",
};

function policy(changes: Partial<JobPolicyConfig>): JobPolicyConfig {
  return {
    ...DEFAULT_JOB_POLICY,
    ...changes,
    include: { ...DEFAULT_JOB_POLICY.include, ...changes.include },
    exclude: { ...DEFAULT_JOB_POLICY.exclude, ...changes.exclude },
  };
}

describe("evaluateJob", () => {
  it("allows every job when the policy is empty", () => {
    expect(evaluateJob(base).status).toBe("MATCHED");
  });

  it("requires configured keywords and rejects configured blocklist terms", () => {
    const required = policy({ include: { ...DEFAULT_JOB_POLICY.include, title: ["engineer"] } });
    expect(evaluateJob(base, new Date(), required).rejectionReasons).toContain("title does not match any required keyword");

    const blocked = policy({ exclude: { ...DEFAULT_JOB_POLICY.exclude, location: ["Lagos"] } });
    expect(evaluateJob(base, new Date(), blocked).rejectionReasons[0]).toContain("blocked keyword");
  });

  it("supports optional remote-only and maximum-age rules", () => {
    expect(evaluateJob(base, new Date("2026-07-30T12:30:00Z"), policy({ remoteOnly: true })).status).toBe("REJECTED");
    expect(evaluateJob(base, new Date("2026-07-30T14:00:00Z"), policy({ maxAgeMinutes: 60 })).status).toBe("REJECTED");
  });

  it("gives manual decisions precedence over policy", () => {
    const rejectAll = policy({ exclude: { ...DEFAULT_JOB_POLICY.exclude, title: ["Accountant"] } });
    expect(evaluateJob(base, new Date(), rejectAll, { manualDecision: "ALLOW" }).status).toBe("MATCHED");
    expect(evaluateJob(base, new Date(), DEFAULT_JOB_POLICY, { manualDecision: "REJECT", manualReason: "Closed" }).status).toBe("REJECTED");
  });
});
