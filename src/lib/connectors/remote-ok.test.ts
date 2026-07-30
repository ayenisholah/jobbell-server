import { afterEach, describe, expect, it, vi } from "vitest";
import { remoteOkConnector } from "@/lib/connectors/remote-ok";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Remote OK connector", () => {
  it("ignores metadata and stale jobs while preserving Remote OK attribution", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([
      { legal: "Please attribute Remote OK" },
      {
        id: "fresh",
        position: "Full Stack AI Engineer",
        company: "Acme",
        location: "Worldwide",
        description: "<p>Remote worldwide React Node LLM</p>",
        tags: ["react", "ai"],
        url: "https://remoteok.com/remote-jobs/123",
        date: "2026-07-30T11:30:00Z",
      },
      {
        id: "stale",
        position: "Old Engineer",
        company: "Old Co",
        url: "https://remoteok.com/remote-jobs/100",
        date: "2026-07-30T08:00:00Z",
      },
    ]), { status: 200 })));

    const jobs = await remoteOkConnector.collect(
      { url: "https://remoteok.com/api" },
      new Date("2026-07-30T11:00:00Z"),
    );

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      externalId: "fresh",
      sourceUrl: "https://remoteok.com/remote-jobs/123",
      applyUrl: "https://remoteok.com/remote-jobs/123",
      timestampConfidence: "EXACT",
    });
    expect(jobs[0].description).toContain("react, ai");
  });
});
