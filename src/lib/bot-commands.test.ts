import { describe, expect, it } from "vitest";
import { parseBotCommand } from "@/lib/bot-commands";

describe("parseBotCommand", () => {
  it("accepts the five owner commands", () => {
    for (const command of ["start", "status", "pause", "resume", "help"]) {
      expect(parseBotCommand(`/${command}`)).toBe(command);
    }
  });

  it("accepts a matching mention and rejects arguments, unknown commands, and other bots", () => {
    expect(parseBotCommand("/status@JobBellBot", "JobBellBot")).toBe("status");
    expect(parseBotCommand("/pause now", "JobBellBot")).toBeNull();
    expect(parseBotCommand("/channels", "JobBellBot")).toBeNull();
    expect(parseBotCommand("/help@OtherBot", "JobBellBot")).toBeNull();
  });
});
