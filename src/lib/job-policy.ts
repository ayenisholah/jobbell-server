import { z } from "zod";
import type { JobPolicyConfig } from "@/lib/types";

const keywordFieldsSchema = z.object({
  title: z.array(z.string().trim().min(1).max(120)).max(100),
  company: z.array(z.string().trim().min(1).max(120)).max(100),
  location: z.array(z.string().trim().min(1).max(120)).max(100),
  description: z.array(z.string().trim().min(1).max(120)).max(100),
  source: z.array(z.string().trim().min(1).max(120)).max(100),
});

export const jobPolicySchema = z.object({
  include: keywordFieldsSchema,
  exclude: keywordFieldsSchema,
  remoteOnly: z.boolean(),
  maxAgeMinutes: z.number().int().min(10).max(10_080).nullable(),
});

export const DEFAULT_JOB_POLICY: JobPolicyConfig = {
  include: { title: [], company: [], location: [], description: [], source: [] },
  exclude: { title: [], company: [], location: [], description: [], source: [] },
  remoteOnly: false,
  maxAgeMinutes: null,
};

export function parseJobPolicy(value: unknown) {
  const parsed = jobPolicySchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_JOB_POLICY;
}

export function policyIsAllowAll(policy: JobPolicyConfig) {
  return !policy.remoteOnly
    && policy.maxAgeMinutes === null
    && Object.values(policy.include).every((values) => values.length === 0)
    && Object.values(policy.exclude).every((values) => values.length === 0);
}

export function policyLines(value: FormDataEntryValue | null) {
  return String(value ?? "")
    .split(/\r?\n|,/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 100);
}
