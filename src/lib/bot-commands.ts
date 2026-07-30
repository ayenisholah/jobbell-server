export const BOT_COMMANDS = ["start", "status", "pause", "resume", "help"] as const;
export type BotCommand = typeof BOT_COMMANDS[number];

export function parseBotCommand(text: string, botUsername?: string): BotCommand | null {
  const match = text.trim().match(/^\/([a-z]+)(?:@([a-z0-9_]+))?\s*$/i);
  if (!match) return null;
  if (match[2] && botUsername && match[2].toLowerCase() !== botUsername.replace(/^@/, "").toLowerCase()) {
    return null;
  }
  const command = match[1].toLowerCase();
  return BOT_COMMANDS.includes(command as BotCommand) ? command as BotCommand : null;
}
