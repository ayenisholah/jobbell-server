import "dotenv/config";
import puppeteer from "puppeteer";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import readline from "node:readline";
import { PrismaClient, SourceKind } from "@prisma/client";

const profileDirectory = process.env.JOB_BOARD_PROFILE_DIR
  ?? join(homedir(), ".local", "share", "jobbell-browser", "chrome");

const boards = [
  { label: "LinkedIn", kind: SourceKind.LINKEDIN_BROWSER, url: "https://www.linkedin.com/jobs/search/?f_TPR=r3600&f_WT=2&keywords=Full%20Stack%20Engineer&sortBy=DD", hosts: ["linkedin.com", "www.linkedin.com"], path: /^\/jobs\/(?:search|collections)/ },
  { label: "LinkedIn", kind: SourceKind.LINKEDIN_BROWSER, url: "https://www.linkedin.com/jobs/search/?f_TPR=r3600&f_WT=2&keywords=AI%20Engineer%20OR%20Machine%20Learning%20Engineer%20OR%20LLM%20Engineer&sortBy=DD", hosts: ["linkedin.com", "www.linkedin.com"], path: /^\/jobs\/(?:search|collections)/ },
  { label: "Jobright", kind: SourceKind.JOBRIGHT_BROWSER, url: "https://jobright.ai/jobs", hosts: ["jobright.ai", "www.jobright.ai"], path: /^\/jobs/ },
  { label: "Wellfound", kind: SourceKind.WELLFOUND_BROWSER, url: "https://wellfound.com/jobs", hosts: ["wellfound.com", "www.wellfound.com"], path: /^\/jobs(?:\/|$)/ },
];

const challengeMarkers = [
  "access denied",
  "additional verification required",
  "captcha",
  "checking if the site connection is secure",
  "complete the security check",
  "security verification",
  "verify you are human",
  "you don't have permission to access",
];

const authMarkers = [
  "log in to continue",
  "please sign in",
  "session has expired",
  "sign in to continue",
];

function classifySavedSearch(value, bodyText) {
  try {
    const url = new URL(value);
    const board = boards.find((candidate) => candidate.hosts.includes(url.hostname.toLowerCase()) && candidate.path.test(url.pathname));
    if (!board || url.protocol !== "https:") return null;
    const pageState = `${url.toString()}\n${bodyText}`.toLowerCase();
    if (challengeMarkers.some((marker) => pageState.includes(marker))) return { board, skipped: "verification or access-denied page" };
    if (/\/(?:login|signin|checkpoint|authwall)(?:\/|[?#]|$)/i.test(url.pathname)
      || authMarkers.some((marker) => pageState.includes(marker))) return { board, skipped: "login page" };
    url.hash = "";
    return { ...board, savedSearchUrl: url.toString() };
  } catch {
    return null;
  }
}

const browser = await puppeteer.launch({
  headless: false,
  userDataDir: profileDirectory,
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
  args: ["--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check"],
  defaultViewport: null,
});

try {
  const pages = await browser.pages();
  const first = pages[0] ?? await browser.newPage();
  await first.goto(boards[0].url, { waitUntil: "domcontentloaded" });
  for (const board of boards.slice(1)) {
    const page = await browser.newPage();
    await page.goto(board.url, { waitUntil: "domcontentloaded" });
  }
  console.log("Sign in manually and configure a saved Full Stack/AI remote search in each tab.");
  console.log("You may duplicate tabs to capture multiple searches for the same board.");
  console.log("Leave every saved results page open, then return here and press Enter.");
  const input = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise((resolve) => input.question("", resolve));
  input.close();

  const captured = [];
  for (const page of await browser.pages()) {
    const bodyText = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
    const result = classifySavedSearch(page.url(), bodyText);
    if (result?.skipped) {
      console.log(`Skipped ${result.board.label}: ${result.skipped}`);
      continue;
    }
    if (result && !captured.some((candidate) => candidate.savedSearchUrl === result.savedSearchUrl)) captured.push(result);
  }
  if (!captured.length) throw new Error("No supported saved-search result pages were open; nothing was configured");

  const db = new PrismaClient();
  try {
    for (const search of captured) {
      const suffix = createHash("sha256").update(search.savedSearchUrl).digest("hex").slice(0, 10);
      const name = `${search.label} saved search ${suffix}`;
      const configured = await db.source.upsert({
        where: { name },
        create: {
          name,
          kind: search.kind,
          enabled: false,
          config: { savedSearchUrl: search.savedSearchUrl, intervalSeconds: 600 },
        },
        update: {
          kind: search.kind,
          config: { savedSearchUrl: search.savedSearchUrl, intervalSeconds: 600 },
          nextScanAt: new Date(),
          lockedUntil: null,
          lastError: null,
        },
      });
      console.log(`Configured ${name}${configured.enabled ? " (enabled)" : " (paused; enable it with the administration CLI)"}`);
    }
  } finally {
    await db.$disconnect();
  }
} finally {
  await browser.close();
}
