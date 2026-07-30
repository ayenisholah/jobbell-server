import { readFile } from "node:fs/promises";
import { Prisma, SourceKind } from "@prisma/client";
import { db } from "../src/lib/db";
import { DEFAULT_JOB_POLICY, jobPolicySchema } from "../src/lib/job-policy";
import { getJobPolicy, reevaluateAllJobs } from "../src/lib/job-policy-service";
import { ensureDefaultSources } from "../src/lib/scanner";

const usage = [
  "JobBell administration",
  "  npm run admin -- status",
  "  npm run admin -- source list",
  "  npm run admin -- source enable <id-or-name>",
  "  npm run admin -- source disable <id-or-name>",
  "  npm run admin -- source scan <id-or-name>",
  "  npm run admin -- source add <greenhouse|lever|ashby> <name> <board-token> [company]",
  "  npm run admin -- policy show",
  "  npm run admin -- policy apply <json-file>",
  "  npm run admin -- policy reset",
].join("\n");

async function sourceByIdentifier(identifier: string | undefined) {
  if (!identifier) throw new Error("A source ID or exact name is required.");
  const source = await db.source.findFirst({
    where: { OR: [{ id: identifier }, { name: identifier }] },
  });
  if (!source) throw new Error(`Source not found: ${identifier}`);
  return source;
}

async function status() {
  await ensureDefaultSources();
  const [state, sources, pending, failed] = await Promise.all([
    db.botState.findUnique({ where: { id: "owner" } }),
    db.source.findMany({ orderBy: { name: "asc" } }),
    db.notificationDelivery.count({ where: { status: "PENDING" } }),
    db.notificationDelivery.count({ where: { status: "FAILED" } }),
  ]);
  console.log(`Bot: ${state?.telegramChatId ? "connected" : "not connected"}; alerts ${state?.paused ? "paused" : "active"}`);
  console.log(`Sources: ${sources.filter((source) => source.enabled).length}/${sources.length} enabled`);
  console.log(`Deliveries: ${pending} pending; ${failed} failed`);
  for (const source of sources.filter((item) => item.lastError)) {
    console.log(`Source error — ${source.name}: ${source.lastError}`);
  }
}

async function listSources() {
  await ensureDefaultSources();
  const sources = await db.source.findMany({ orderBy: { name: "asc" } });
  for (const source of sources) {
    const health = source.lastError ? `error: ${source.lastError}` : "healthy";
    console.log(`${source.id}\t${source.enabled ? "enabled" : "paused"}\t${source.kind}\t${source.name}\t${health}`);
  }
}

async function changeSource(action: string, identifier: string | undefined) {
  const source = await sourceByIdentifier(identifier);
  if (action === "scan") {
    await db.source.update({
      where: { id: source.id },
      data: { nextScanAt: new Date(), lockedUntil: null },
    });
    console.log(`${source.name} is scheduled for an immediate scan.`);
    return;
  }
  const enabled = action === "enable";
  await db.source.update({
    where: { id: source.id },
    data: {
      enabled,
      nextScanAt: enabled ? new Date() : source.nextScanAt,
      lockedUntil: null,
      lastError: enabled ? null : source.lastError,
    },
  });
  console.log(`${source.name} is ${enabled ? "enabled" : "paused"}.`);
}

async function addSource(args: string[]) {
  const [kindName, name, token, company = name] = args;
  if (!kindName || !name || !token) throw new Error("Source kind, name, and board token are required.");
  const kinds = {
    greenhouse: { kind: SourceKind.GREENHOUSE, key: "boardToken" },
    lever: { kind: SourceKind.LEVER, key: "site" },
    ashby: { kind: SourceKind.ASHBY, key: "boardToken" },
  } as const;
  const selected = kinds[kindName.toLowerCase() as keyof typeof kinds];
  if (!selected) throw new Error("Source kind must be greenhouse, lever, or ashby.");
  const config = { [selected.key]: token, company };
  const source = await db.source.create({
    data: {
      kind: selected.kind,
      name,
      config: config as Prisma.InputJsonValue,
    },
  });
  console.log(`Added and enabled ${source.name} (${source.id}).`);
}

async function policy(action: string | undefined, file: string | undefined) {
  if (action === "show") {
    console.log(JSON.stringify(await getJobPolicy(), null, 2));
    return;
  }
  let config = DEFAULT_JOB_POLICY;
  if (action === "apply") {
    if (!file) throw new Error("A policy JSON file is required.");
    config = jobPolicySchema.parse(JSON.parse(await readFile(file, "utf8")));
  } else if (action !== "reset") {
    throw new Error("Policy action must be show, apply, or reset.");
  }
  await db.jobPolicy.upsert({
    where: { id: "default" },
    create: { id: "default", config: config as unknown as Prisma.InputJsonValue },
    update: { config: config as unknown as Prisma.InputJsonValue },
  });
  const result = await reevaluateAllJobs({ queueFresh: true });
  console.log(`Policy ${action === "reset" ? "reset" : "applied"}; ${result.evaluated} jobs re-evaluated.`);
}

async function main() {
  const [group, action, ...args] = process.argv.slice(2);
  if (group === "status") return status();
  if (group === "source" && action === "list") return listSources();
  if (group === "source" && ["enable", "disable", "scan"].includes(action)) return changeSource(action, args[0]);
  if (group === "source" && action === "add") return addSource(args);
  if (group === "policy") return policy(action, args[0]);
  throw new Error(usage);
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
