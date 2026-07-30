import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { DEFAULT_JOB_POLICY, parseJobPolicy } from "@/lib/job-policy";
import { evaluateJob } from "@/lib/matcher";
import type { JobPolicyConfig, TimestampConfidence } from "@/lib/types";

const storedJobInclude = {
  company: true,
  sources: { include: { source: true } },
} satisfies Prisma.JobInclude;

type StoredJob = Prisma.JobGetPayload<{ include: typeof storedJobInclude }>;

export async function getJobPolicy(): Promise<JobPolicyConfig> {
  const stored = await db.jobPolicy.upsert({
    where: { id: "default" },
    create: { id: "default", config: DEFAULT_JOB_POLICY as unknown as Prisma.InputJsonValue },
    update: {},
  });
  return parseJobPolicy(stored.config);
}

function evaluateStoredJob(job: StoredJob, policy: JobPolicyConfig, now: Date) {
  return evaluateJob({
    externalId: job.id,
    sourceUrl: job.canonicalUrl,
    title: job.title,
    company: job.company.displayName,
    companyWebsite: job.company.website,
    companyCountry: job.company.countryCode,
    companySizeMin: job.company.sizeMin,
    companySizeMax: job.company.sizeMax,
    startupSignal: job.company.startupSignal,
    location: job.location,
    description: job.description,
    applyUrl: job.applyUrl,
    publishedAt: job.publishedAt,
    timestampConfidence: job.timestampConfidence as TimestampConfidence,
  }, now, policy, {
    sourceNames: job.sources.map(({ source }) => source.name),
    manualDecision: job.manualDecision,
    manualReason: job.manualReason,
    observedAt: job.firstSeenAt,
  });
}

async function queueJob(jobId: string, connected: boolean) {
  if (!connected) return;
  await db.notificationDelivery.upsert({
    where: { jobId },
    create: { jobId },
    update: {},
  });
}

export async function reevaluateJob(jobId: string, options: { queueIfFresh?: boolean } = {}) {
  const [policy, job, owner] = await Promise.all([
    getJobPolicy(),
    db.job.findUniqueOrThrow({ where: { id: jobId }, include: storedJobInclude }),
    options.queueIfFresh
      ? db.botState.findUnique({ where: { id: "owner" }, select: { telegramChatId: true } })
      : Promise.resolve(null),
  ]);
  const now = new Date();
  const decision = evaluateStoredJob(job, policy, now);
  await db.job.update({
    where: { id: job.id },
    data: {
      matchStatus: decision.status,
      matchScore: decision.score,
      matchReasons: decision.reasons,
      rejectionReasons: decision.rejectionReasons,
      remoteWorldwide: decision.remoteWorldwide,
      stackTags: decision.tags,
    },
  });
  const observedAt = job.publishedAt ?? job.firstSeenAt;
  const freshAfter = new Date(now.getTime() - env().NOTIFICATION_FRESHNESS_MINUTES * 60_000);
  if (
    options.queueIfFresh
    && job.matchStatus !== "MATCHED"
    && decision.status === "MATCHED"
    && observedAt >= freshAfter
  ) {
    await queueJob(job.id, Boolean(owner?.telegramChatId));
  }
  return decision;
}

export async function reevaluateAllJobs(options: { queueFresh?: boolean } = {}) {
  const [policy, jobs, owner] = await Promise.all([
    getJobPolicy(),
    db.job.findMany({ include: storedJobInclude }),
    options.queueFresh
      ? db.botState.findUnique({ where: { id: "owner" }, select: { telegramChatId: true } })
      : Promise.resolve(null),
  ]);
  const now = new Date();
  const freshAfter = new Date(now.getTime() - env().NOTIFICATION_FRESHNESS_MINUTES * 60_000);
  let newlyAllowed = 0;
  for (const job of jobs) {
    const decision = evaluateStoredJob(job, policy, now);
    await db.job.update({
      where: { id: job.id },
      data: {
        matchStatus: decision.status,
        matchScore: decision.score,
        matchReasons: decision.reasons,
        rejectionReasons: decision.rejectionReasons,
        remoteWorldwide: decision.remoteWorldwide,
        stackTags: decision.tags,
      },
    });
    const observedAt = job.publishedAt ?? job.firstSeenAt;
    if (
      options.queueFresh
      && job.matchStatus !== "MATCHED"
      && decision.status === "MATCHED"
      && observedAt >= freshAfter
    ) {
      await queueJob(job.id, Boolean(owner?.telegramChatId));
      newlyAllowed += 1;
    }
  }
  return { evaluated: jobs.length, newlyAllowed };
}
