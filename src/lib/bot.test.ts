import { describe, expect, it } from "vitest";
import { isOwnerUpdate, nextUpdateOffset, retryDelay } from "@/lib/bot";
import type { TelegramUpdate } from "@/lib/telegram";

function update(ownerId: number, type = "private"): TelegramUpdate {
  return {
    update_id: 41,
    message: {
      message_id: 1,
      text: "/status",
      chat: { id: ownerId, type },
      from: { id: ownerId },
    },
  };
}

describe("Telegram polling safety", () => {
  it("accepts only the configured owner in a private chat", () => {
    expect(isOwnerUpdate(update(123), "123")).toBe(true);
    expect(isOwnerUpdate(update(456), "123")).toBe(false);
    expect(isOwnerUpdate(update(123, "group"), "123")).toBe(false);
    expect(isOwnerUpdate({ update_id: 42 }, "123")).toBe(false);
  });

  it("advances offsets monotonically past each handled update", () => {
    expect(nextUpdateOffset(0, 41)).toBe(42);
    expect(nextUpdateOffset(50, 41)).toBe(50);
  });

  it("bounds polling retry backoff", () => {
    expect(retryDelay(1)).toBe(2_000);
    expect(retryDelay(10)).toBe(30_000);
  });
});
