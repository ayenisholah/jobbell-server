import "dotenv/config";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const optionalEmail = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().email().optional(),
);

const optionalString = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().min(1).optional(),
);

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_OWNER_ID: z.string().regex(/^\d+$/),
  TELEGRAM_POLL_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(50).default(30),
  SCAN_INTERVAL_SECONDS: z.coerce.number().int().min(300).default(600),
  SCAN_OVERLAP_MINUTES: z.coerce.number().int().min(60).max(360).default(90),
  NOTIFICATION_FRESHNESS_MINUTES: z.coerce.number().int().min(10).max(180).default(60),
  WORKER_IDLE_SECONDS: z.coerce.number().int().min(5).max(300).default(30),
  IMAP_HOST: z.string().min(1).default("imap.gmail.com"),
  IMAP_PORT: z.coerce.number().int().min(1).max(65535).default(993),
  IMAP_SECURE: z.string().default("true").transform((value) => value === "true"),
  IMAP_USER: optionalEmail,
  IMAP_PASSWORD: optionalString,
  IMAP_MAILBOX: z.string().min(1).default("INBOX"),
  JOB_BOARD_PROFILE_DIR: z.string().min(1).default(join(homedir(), ".local", "share", "jobbell-browser", "chrome")),
  PUPPETEER_EXECUTABLE_PATH: optionalString,
});

export type ServerEnv = z.infer<typeof schema>;
let cached: ServerEnv | undefined;

export function env() {
  cached ??= schema.parse(process.env);
  return cached;
}

export function resetEnvForTests() {
  cached = undefined;
}
