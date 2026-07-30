import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { parseBotCommand } from "@/lib/bot-commands";
import {
  escapeTelegramHtml,
  sendTelegramMessage,
  telegram,
  type TelegramUpdate,
} from "@/lib/telegram";

const helpText = [
  "<b>🔔 JobBell commands</b>",
  "/start — connect this private chat",
  "/status — show bot and source health",
  "/pause — pause job alerts",
  "/resume — resume job alerts",
  "/help — show this message",
].join("\n");

export function isOwnerUpdate(update: TelegramUpdate, ownerId: string) {
  const message = update.message;
  return message?.chat.type === "private" && String(message.from?.id ?? "") === ownerId;
}

export function nextUpdateOffset(current: number, updateId: number) {
  return Math.max(current, updateId + 1);
}

async function statusText() {
  const [state, enabledSources, failedSources, pending] = await Promise.all([
    db.botState.findUnique({ where: { id: "owner" } }),
    db.source.count({ where: { enabled: true } }),
    db.source.count({ where: { enabled: true, lastError: { not: null } } }),
    db.notificationDelivery.count({ where: { status: "PENDING" } }),
  ]);
  const mode = state?.paused ? "paused" : "active";
  const connection = state?.telegramChatId ? "connected" : "not connected";
  return [
    "<b>JobBell status</b>",
    `Alerts: ${mode}`,
    `Private chat: ${connection}`,
    `Enabled sources: ${enabledSources}`,
    `Sources with errors: ${failedSources}`,
    `Pending alerts: ${pending}`,
  ].join("\n");
}

export async function handleTelegramUpdate(update: TelegramUpdate, botUsername?: string) {
  const config = env();
  if (!isOwnerUpdate(update, config.TELEGRAM_OWNER_ID)) return "ignored" as const;
  const message = update.message;
  if (!message?.text || !message.from) return "ignored" as const;
  const command = parseBotCommand(message.text, botUsername);
  if (!command) return "ignored" as const;

  const chatId = String(message.chat.id);
  if (command === "start") {
    await db.botState.upsert({
      where: { id: "owner" },
      create: {
        id: "owner",
        telegramOwnerId: config.TELEGRAM_OWNER_ID,
        telegramChatId: chatId,
        telegramUsername: message.from.username,
      },
      update: {
        telegramOwnerId: config.TELEGRAM_OWNER_ID,
        telegramChatId: chatId,
        telegramUsername: message.from.username,
        paused: false,
        lastError: null,
      },
    });
    await sendTelegramMessage(chatId, `JobBell is connected to this private chat.\n\n${helpText}`);
    return "handled" as const;
  }

  const state = await db.botState.findUnique({ where: { id: "owner" } });
  if (!state?.telegramChatId) {
    await sendTelegramMessage(chatId, "Connect this chat first with /start.");
    return "handled" as const;
  }

  if (command === "help") {
    await sendTelegramMessage(chatId, helpText);
  } else if (command === "status") {
    await sendTelegramMessage(chatId, await statusText());
  } else {
    const paused = command === "pause";
    await db.botState.update({
      where: { id: "owner" },
      data: { paused, lastError: null },
    });
    await sendTelegramMessage(chatId, paused ? "Job alerts are paused." : "Job alerts are active.");
  }
  return "handled" as const;
}

export function retryDelay(attempt: number) {
  return Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
}

async function wait(ms: number, signal: AbortSignal) {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

export async function runTelegramPolling(signal: AbortSignal) {
  const config = env();
  const me = await telegram<{ username?: string }>("getMe", {});
  await telegram("deleteWebhook", { drop_pending_updates: false });
  await telegram("setMyCommands", {
    scope: { type: "all_private_chats" },
    commands: [
      { command: "start", description: "Connect this private chat" },
      { command: "status", description: "Show JobBell health" },
      { command: "pause", description: "Pause job alerts" },
      { command: "resume", description: "Resume job alerts" },
      { command: "help", description: "Show JobBell commands" },
    ],
  });

  let offset = 0;
  let failures = 0;
  console.log(`Telegram polling started for @${me.username ?? "unknown"}.`);
  while (!signal.aborted) {
    try {
      const updates = await telegram<TelegramUpdate[]>("getUpdates", {
        offset,
        timeout: config.TELEGRAM_POLL_TIMEOUT_SECONDS,
        allowed_updates: ["message"],
      }, {
        signal,
        timeoutMs: (config.TELEGRAM_POLL_TIMEOUT_SECONDS + 10) * 1_000,
      });
      failures = 0;
      for (const update of updates) {
        offset = nextUpdateOffset(offset, update.update_id);
        await handleTelegramUpdate(update, me.username).catch(async (error) => {
          const message = error instanceof Error ? error.message : "command failed";
          console.error(`Telegram update ${update.update_id}: ${message}`);
          if (isOwnerUpdate(update, config.TELEGRAM_OWNER_ID) && update.message) {
            await sendTelegramMessage(
              String(update.message.chat.id),
              `Command failed: ${escapeTelegramHtml(message.slice(0, 300))}`,
            ).catch(() => undefined);
          }
        });
      }
    } catch (error) {
      if (signal.aborted) break;
      failures += 1;
      console.error("Telegram polling failed:", error instanceof Error ? error.message : error);
      await wait(retryDelay(failures), signal);
    }
  }
}
