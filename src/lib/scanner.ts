import { Prisma, SourceKind } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { safeError } from "@/lib/errors";
import { connectorFor } from "@/lib/connectors";
import { getJobPolicy } from "@/lib/job-policy-service";
import { evaluateJob } from "@/lib/matcher";
import type { CollectedJob, JobPolicyConfig, SourceConfig } from "@/lib/types";
import { canonicalUrl, jobDedupeKey, jobFingerprint, normalizeText } from "@/lib/url";

const lockMs = 20 * 60_000;

export function sourceIntervalSeconds(config: SourceConfig) {
  const requested = config.intervalSeconds;
  return typeof requested === "number" && Number.isFinite(requested)
    ? Math.max(600, Math.min(86_400, Math.trunc(requested)))
    : env().SCAN_INTERVAL_SECONDS;
}

export async function ensureDefaultSources() {
  const defaults = [
    { name: "We Work Remotely", kind: SourceKind.WWR_RSS, config: { url: "https://weworkremotely.com/remote-jobs.rss" } },
    { name: "Remote OK", kind: SourceKind.REMOTE_OK, config: { url: "https://remoteok.com/api" } },
    { name: "Job alert inbox", kind: SourceKind.EMAIL_ALERT, config: {} },
  ];
  for (const source of defaults) {
    await db.source.upsert({ where: { name: source.name }, create: source, update: {} });
  }
}

export async function claimDueSource() {
  const now = new Date();
  const source = await db.source.findFirst({
    where: { enabled: true, nextScanAt: { lte: now }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    orderBy: { nextScanAt: "asc" },
  });
  if (!source) return null;
  const claimed = await db.source.updateMany({
    where: { id: source.id, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(Date.now() + lockMs) },
  });
  return claimed.count === 1 ? source : null;
}

async function upsertCompany(job: CollectedJob) {
  const normalizedName = normalizeText(job.company) || "unknown";
  const existing = await db.company.findUnique({ where: { normalizedName } });
  if (!existing) {
    return db.company.create({
      data: {
        normalizedName,
        displayName: job.company,
        website: job.companyWebsite ?? null,
        countryCode: job.companyCountry?.toUpperCase() ?? null,
        sizeMin: job.companySizeMin ?? null,
        sizeMax: job.companySizeMax ?? null,
        startupSignal: Boolean(job.startupSignal),
      },
    });
  }
  const data: Prisma.CompanyUpdateInput = {
    displayName: existing.displayName === "Unknown" ? job.company : existing.displayName,
    startupSignal: existing.startupSignal || Boolean(job.startupSignal),
  };
  if (!existing.website && job.companyWebsite) data.website = job.companyWebsite;
  if (!existing.countryCode && job.companyCountry) data.countryCode = job.companyCountry.toUpperCase();
  if (existing.sizeMin === null && job.companySizeMin != null) data.sizeMin = job.companySizeMin;
  if (existing.sizeMax === null && job.companySizeMax != null) data.sizeMax = job.companySizeMax;
  return db.company.update({ where: { id: existing.id }, data });
}

export function shouldNotify(job: CollectedJob, sourceHadBaseline: boolean, isNew: boolean, freshAfter: Date) {
  if (!isNew) return false;
  if (!sourceHadBaseline && job.publishedAt && job.publishedAt < freshAfter) return false;
  return true;
}

function atsDiscovery(job: CollectedJob) {
  try {
    const url = new URL(job.applyUrl);
    const parts = url.pathname.split("/").filter(Boolean);
    if ((url.hostname === "boards.greenhouse.io" || url.hostname === "job-boards.greenhouse.io") && parts[0]) {
      return { name: `${job.company} careers (Greenhouse)`, kind: SourceKind.GREENHOUSE, config: { boardToken: parts[0], company: job.company } };
    }
    if (url.hostname === "jobs.lever.co" && parts[0]) {
      return { name: `${job.company} careers (Lever)`, kind: SourceKind.LEVER, config: { site: parts[0], company: job.company } };
    }
    if (url.hostname === "jobs.ashbyhq.com" && parts[0]) {
      return { name: `${job.company} careers (Ashby)`, kind: SourceKind.ASHBY, config: { boardToken: parts[0], company: job.company } };
    }
  } catch {
    return null;
  }
  return null;
}

async function ingestJob(
  source: Awaited<ReturnType<typeof claimDueSource>> & {},
  job: CollectedJob,
  freshAfter: Date,
  policy: JobPolicyConfig,
) {
  const company = await upsertCompany(job);
  const enriched = {
    ...job,
    companyCountry: company.countryCode ?? job.companyCountry,
    companySizeMin: company.sizeMin ?? job.companySizeMin,
    companySizeMax: company.sizeMax ?? job.companySizeMax,
    startupSignal: company.startupSignal || Boolean(job.startupSignal),
  };
  const fingerprint = jobFingerprint(job);
  const dedupeKey = jobDedupeKey(job);
  const existing = await db.job.findFirst({
    where: { OR: [{ fingerprint }, { dedupeKey }] },
    include: { sources: { include: { source: true } } },
  });
  const decision = evaluateJob(enriched, new Date(), policy, {
    sourceNames: [...new Set([...(existing?.sources.map(({ source: observedSource }) => observedSource.name) ?? []), source.name])],
    manualDecision: existing?.manualDecision,
    manualReason: existing?.manualReason,
    observedAt: existing?.firstSeenAt ?? new Date(),
  });
  const canonical = canonicalUrl(job.applyUrl);
  const stored = existing
    ? await db.job.update({
      where: { id: existing.id },
      data: {
        lastSeenAt: new Date(),
        companyId: company.id,
        description: job.description.slice(0, 30_000),
        publishedAt: job.publishedAt ?? undefined,
        timestampConfidence: job.timestampConfidence,
        remoteWorldwide: decision.remoteWorldwide,
        stackTags: decision.tags,
        matchScore: decision.score,
        matchStatus: decision.status,
        matchReasons: decision.reasons,
        rejectionReasons: decision.rejectionReasons,
      },
    })
    : await db.job.create({
      data: {
      fingerprint,
      dedupeKey,
      companyId: company.id,
      title: job.title.slice(0, 300),
      normalizedTitle: normalizeText(job.title),
      location: job.location.slice(0, 500),
      description: job.description.slice(0, 30_000),
      applyUrl: canonical,
      canonicalUrl: canonical,
      publishedAt: job.publishedAt ?? null,
      timestampConfidence: job.timestampConfidence,
      remoteWorldwide: decision.remoteWorldwide,
      stackTags: decision.tags,
      matchScore: decision.score,
      matchStatus: decision.status,
      matchReasons: decision.reasons,
      rejectionReasons: decision.rejectionReasons,
      },
    });
  await db.jobSource.upsert({
    where: { sourceId_externalId: { sourceId: source.id, externalId: job.externalId.slice(0, 500) } },
    create: { sourceId: source.id, jobId: stored.id, externalId: job.externalId.slice(0, 500), sourceUrl: job.sourceUrl.slice(0, 2000) },
    update: { jobId: stored.id, sourceUrl: job.sourceUrl.slice(0, 2000), observedAt: new Date() },
  });

  if (decision.status === "MATCHED" && shouldNotify(job, source.baselineAt !== null, !existing, freshAfter)) {
    const owner = await db.botState.findUnique({
      where: { id: "owner" },
      select: { telegramChatId: true },
    });
    if (owner?.telegramChatId) {
      await db.notificationDelivery.upsert({
        where: { jobId: stored.id },
        create: { jobId: stored.id },
        update: {},
      });
    }
  }

  const discovered = atsDiscovery(job);
  if (discovered) {
    await db.source.upsert({
      where: { name: discovered.name },
      create: { ...discovered, config: discovered.config as Prisma.InputJsonValue },
      update: {},
    });
  }
  return decision.status === "MATCHED";
}

export async function scanSource(source: NonNullable<Awaited<ReturnType<typeof claimDueSource>>>) {
  const run = await db.scanRun.create({ data: { sourceId: source.id } });
  const scanStartedAt = new Date();
  const since = new Date(scanStartedAt.getTime() - env().SCAN_OVERLAP_MINUTES * 60_000);
  const freshAfter = new Date(scanStartedAt.getTime() - env().NOTIFICATION_FRESHNESS_MINUTES * 60_000);
  const config = source.config as SourceConfig;
  const intervalSeconds = sourceIntervalSeconds(config);
  try {
    const jobs = await connectorFor(source.kind).collect(config, since);
    const policy = await getJobPolicy();
    let matched = 0;
    for (const job of jobs) {
      if (await ingestJob(source, job, freshAfter, policy)) matched += 1;
    }
    const completedAt = new Date();
    await db.$transaction([
      db.scanRun.update({ where: { id: run.id }, data: { status: "COMPLETE", completedAt, collected: jobs.length, matched } }),
      db.source.update({
        where: { id: source.id },
        data: {
          baselineAt: source.baselineAt ?? completedAt,
          lastScanAt: completedAt,
          nextScanAt: new Date(completedAt.getTime() + intervalSeconds * 1000),
          lockedUntil: null,
          failureCount: 0,
          lastError: null,
        },
      }),
    ]);
    return { collected: jobs.length, matched };
  } catch (error) {
    const failureCount = source.failureCount + 1;
    const message = safeError(error).slice(0, 500);
    const retryMs = Math.min(intervalSeconds * 1000, 60_000 * 2 ** Math.min(failureCount, 6));
    await db.$transaction([
      db.scanRun.update({ where: { id: run.id }, data: { status: "FAILED", completedAt: new Date(), error: message } }),
      db.source.update({
        where: { id: source.id },
        data: { lastScanAt: new Date(), nextScanAt: new Date(Date.now() + retryMs), lockedUntil: null, failureCount, lastError: message },
      }),
    ]);
    throw error;
  }
}
