import puppeteer, { type Browser } from "puppeteer";
import { env } from "@/lib/env";

let browserPromise: Promise<Browser> | undefined;

async function launchBrowser() {
  const browser = await puppeteer.launch({
    headless: true,
    userDataDir: env().JOB_BOARD_PROFILE_DIR,
    executablePath: env().PUPPETEER_EXECUTABLE_PATH,
    args: [
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
    ],
  });
  browser.on("disconnected", () => {
    browserPromise = undefined;
  });
  return browser;
}

export async function sharedBrowser() {
  browserPromise ??= launchBrowser().catch((error) => {
    browserPromise = undefined;
    throw error;
  });
  return browserPromise;
}

export async function closeSharedBrowser() {
  const current = browserPromise;
  browserPromise = undefined;
  if (current) await (await current).close().catch(() => undefined);
}
