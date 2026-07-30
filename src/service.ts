import { closeSharedBrowser } from "@/lib/browser-session";
import { db } from "@/lib/db";
import { deliverPendingDigest } from "@/lib/delivery";
import { env } from "@/lib/env";
import { runTelegramPolling } from "@/lib/bot";
import { claimDueSource, ensureDefaultSources, scanSource } from "@/lib/scanner";

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

export async function runScanner(signal: AbortSignal) {
  await ensureDefaultSources();
  while (!signal.aborted) {
    const source = await claimDueSource();
    if (source) {
      try {
        const result = await scanSource(source);
        console.log(`${new Date().toISOString()} ${source.name}: ${result.collected} collected, ${result.matched} matched`);
      } catch (error) {
        console.error(`${new Date().toISOString()} ${source.name}:`, error instanceof Error ? error.message : "scan failed");
      }
    }
    await deliverPendingDigest();
    if (!source && !signal.aborted) await wait(env().WORKER_IDLE_SECONDS * 1_000, signal);
  }
}

async function main() {
  env();
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);

  const storedOwner = await db.botState.findUnique({ where: { id: "owner" } });
  if (!storedOwner) {
    await db.botState.create({
      data: { id: "owner", telegramOwnerId: env().TELEGRAM_OWNER_ID },
    });
  } else if (storedOwner.telegramOwnerId !== env().TELEGRAM_OWNER_ID) {
    await db.botState.update({
      where: { id: "owner" },
      data: {
        telegramOwnerId: env().TELEGRAM_OWNER_ID,
        telegramChatId: null,
        telegramUsername: null,
        paused: false,
        lastError: null,
      },
    });
  }

  const tasks = [
    runScanner(controller.signal),
    runTelegramPolling(controller.signal),
  ];
  try {
    await Promise.all(tasks);
  } finally {
    controller.abort();
    await Promise.allSettled(tasks);
  }
}

void main()
  .catch((error) => {
    console.error("JobBell stopped unexpectedly:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeSharedBrowser();
    await db.$disconnect();
  });
