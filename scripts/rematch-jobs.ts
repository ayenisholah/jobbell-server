import { db } from "../src/lib/db";
import { reevaluateAllJobs } from "../src/lib/job-policy-service";
import { jobDedupeKey } from "../src/lib/url";

const aggregators = ["linkedin.com", "jobright.ai", "indeed.com", "wellfound.com", "remoteok.com", "weworkremotely.com"];
const directAts = ["boards.greenhouse.io", "job-boards.greenhouse.io", "jobs.lever.co", "jobs.ashbyhq.com"];

function applyUrlRank(value: string) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    if (directAts.some((domain) => host === domain || host.endsWith(`.${domain}`))) return 3;
    if (aggregators.some((domain) => host === domain || host.endsWith(`.${domain}`))) return 1;
    return 2;
  } catch {
    return 0;
  }
}

async function mergeDuplicates() {
  const jobs = await db.job.findMany({
    include: {
      company: true,
      delivery: true,
    },
    orderBy: { firstSeenAt: "asc" },
  });
  const groups = new Map<string, typeof jobs>();
  for (const job of jobs) {
    const key = jobDedupeKey({
      company: job.company.displayName,
      title: job.title,
      location: job.location,
    });
    groups.set(key, [...(groups.get(key) ?? []), job]);
  }

  let merged = 0;
  for (const [dedupeKey, group] of groups) {
    const survivor = group[0];
    const bestApply = [...group].sort((a, b) => applyUrlRank(b.applyUrl) - applyUrlRank(a.applyUrl))[0];
    for (const duplicate of group.slice(1)) {
      await db.$transaction(async (transaction) => {
        await transaction.jobSource.updateMany({
          where: { jobId: duplicate.id },
          data: { jobId: survivor.id },
        });
        if (duplicate.delivery) {
          const existing = await transaction.notificationDelivery.findUnique({ where: { jobId: survivor.id } });
          if (!existing) {
            await transaction.notificationDelivery.update({
              where: { id: duplicate.delivery.id },
              data: { jobId: survivor.id },
            });
          } else {
            await transaction.notificationDelivery.delete({ where: { id: duplicate.delivery.id } });
          }
        }
        await transaction.job.delete({ where: { id: duplicate.id } });
      });
      merged += 1;
    }
    const published = group.flatMap((job) => job.publishedAt ? [job.publishedAt] : []).sort((a, b) => a.getTime() - b.getTime())[0];
    await db.job.update({
      where: { id: survivor.id },
      data: {
        dedupeKey,
        firstSeenAt: group[0].firstSeenAt,
        lastSeenAt: group.reduce((latest, job) => job.lastSeenAt > latest ? job.lastSeenAt : latest, survivor.lastSeenAt),
        publishedAt: published,
        applyUrl: bestApply.applyUrl,
        canonicalUrl: bestApply.canonicalUrl,
      },
    });
  }
  return merged;
}

async function main() {
  const merged = await mergeDuplicates();
  const result = await reevaluateAllJobs({ queueFresh: true });
  console.log(`Merged ${merged} duplicates; re-evaluated ${result.evaluated} jobs; ${result.newlyAllowed} fresh jobs newly allowed.`);
}

main()
  .finally(() => db.$disconnect())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
