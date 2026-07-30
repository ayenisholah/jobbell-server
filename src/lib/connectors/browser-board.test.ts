// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import {
  BrowserBoardError,
  browserPageState,
  canonicalJobrightUrl,
  credibleJobrightField,
  extractJobrightListings,
  jobrightHasNoJobs,
  listingsToJobs,
  validateSavedSearchUrl,
} from "@/lib/connectors/browser-board";

describe("authenticated board collectors", () => {
  it("allows only the configured HTTPS board host", () => {
    expect(validateSavedSearchUrl("LINKEDIN_BROWSER", "https://www.linkedin.com/jobs/search/?keywords=ai"))
      .toContain("linkedin.com/jobs/search");
    expect(() => validateSavedSearchUrl("LINKEDIN_BROWSER", "https://linkedin.com.example.test/jobs/search"))
      .toThrow(BrowserBoardError);
    expect(() => validateSavedSearchUrl("INDEED_BROWSER", "http://www.indeed.com/jobs?q=ai"))
      .toThrow(/approved HTTPS host/);
  });

  it("classifies login and verification pages separately", () => {
    expect(browserPageState("https://www.linkedin.com/login", "Welcome")).toBe("AUTH_REQUIRED");
    expect(browserPageState("https://www.indeed.com/jobs", "Complete the security check")).toBe("CHALLENGE");
    expect(browserPageState("https://wellfound.com/jobs", "Checking if the site connection is secure")).toBe("CHALLENGE");
    expect(browserPageState("https://remote.co/remote-jobs/", "You don't have permission to access this server")).toBe("CHALLENGE");
    expect(browserPageState("https://wellfound.com/jobs", "Remote jobs for startups")).toBeNull();
  });

  it("normalizes, timestamps, and deduplicates extracted job cards", () => {
    const jobs = listingsToJobs("LINKEDIN_BROWSER", [
      {
        title: "Senior Full Stack AI Engineer",
        company: "Acme",
        location: "Remote worldwide",
        description: "React Node LLM",
        applyUrl: "https://www.linkedin.com/jobs/view/123",
        publishedText: "2 hours ago",
      },
      {
        title: "Senior Full Stack AI Engineer",
        company: "Acme",
        location: "Remote worldwide",
        description: "duplicate",
        applyUrl: "https://www.linkedin.com/jobs/view/123",
      },
    ], "https://www.linkedin.com/jobs/search", new Date("2026-07-30T12:00:00Z"));
    expect(jobs).toHaveLength(1);
    expect(jobs[0].externalId).toMatch(/^[a-f0-9]{64}$/);
    expect(jobs[0].publishedAt?.toISOString()).toBe("2026-07-30T10:00:00.000Z");
  });

  it("marks Wellfound listings as startup signals", () => {
    const [job] = listingsToJobs("WELLFOUND_BROWSER", [{
      title: "AI Engineer",
      company: "Tiny Co",
      location: "Remote anywhere",
      description: "LLM role",
      applyUrl: "https://wellfound.com/jobs/123-ai-engineer",
      publishedText: "2026-07-30T11:00:00Z",
    }], "https://wellfound.com/jobs", new Date("2026-07-30T12:00:00Z"));
    expect(job.startupSignal).toBe(true);
    expect(job.publishedAt?.toISOString()).toBe("2026-07-30T11:00:00.000Z");
  });

  it.each([
    ["Jobs", "https://jobright.ai/jobs/recommend"],
    ["Resume", "https://jobright.ai/jobs/resume"],
    ["Profile", "https://jobright.ai/jobs/profile"],
    ["Liked0", "https://jobright.ai/jobs/liked"],
    ["Applied0", "https://jobright.ai/jobs/applied"],
    ["External0", "https://jobright.ai/jobs/external"],
  ])("rejects the Jobright navigation item %s", (title, applyUrl) => {
    expect(canonicalJobrightUrl(applyUrl)).toBeNull();
    expect(credibleJobrightField(title)).toBe(false);
    expect(listingsToJobs("JOBRIGHT_BROWSER", [{
      title,
      company: "RecommendedLiked0Applied0External0",
      location: "",
      description: "",
      applyUrl,
    }], "https://jobright.ai/jobs")).toEqual([]);
  });

  it("extracts strict Jobright cards and deduplicates listing links", () => {
    document.body.innerHTML = `
      <nav>
        <a href="https://jobright.ai/jobs/recommend">Jobs</a>
        <a href="https://jobright.ai/jobs/resume">Resume</a>
      </nav>
      <article data-testid="job-card">
        <a href="https://jobright.ai/jobs/info/6a6b9860acb0a61f9dbc1c01?source=search">
          <h2 data-testid="job-title">Senior AI Platform Engineer</h2>
        </a>
        <p data-testid="company-name">Acme Systems</p>
        <p class="index_primary-location__szO4T">Lagos, Nigeria (Remote)</p>
        <time datetime="2026-07-30T11:42:00Z">18 minutes ago</time>
        <p>Build production LLM services in TypeScript.</p>
        <a href="/jobs/info/6a6b9860acb0a61f9dbc1c01">Duplicate link</a>
      </article>
    `;

    const listings = extractJobrightListings(document);
    expect(listings).toHaveLength(1);
    expect(listings[0]).toMatchObject({
      title: "Senior AI Platform Engineer",
      company: "Acme Systems",
      location: "Lagos, Nigeria (Remote)",
      publishedText: "2026-07-30T11:42:00Z",
      applyUrl: "https://jobright.ai/jobs/info/6a6b9860acb0a61f9dbc1c01",
    });

    const jobs = listingsToJobs(
      "JOBRIGHT_BROWSER",
      listings,
      "https://jobright.ai/jobs/search",
      new Date("2026-07-30T12:00:00Z"),
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].publishedAt?.toISOString()).toBe("2026-07-30T11:42:00.000Z");

    const serializedExtractor = new Function(
      "document",
      `return (${extractJobrightListings.toString()})(document)`,
    );
    expect(serializedExtractor(document)).toHaveLength(1);
  });

  it("rejects malformed Jobright cards and non-Jobright listing hosts", () => {
    document.body.innerHTML = `
      <article data-testid="job-card">
        <a href="https://jobright.ai/jobs/info/real-id"><h2>Profile</h2></a>
        <p data-testid="company-name">Acme</p>
      </article>
      <article data-testid="job-card">
        <a href="https://jobright.ai/jobs/info/missing-company"><h2>AI Engineer</h2></a>
      </article>
      <article data-testid="job-card">
        <a href="https://jobright.ai.example.test/jobs/info/fake"><h2>AI Engineer</h2></a>
        <p data-testid="company-name">Acme</p>
      </article>
    `;
    expect(extractJobrightListings(document)).toEqual([]);
    expect(canonicalJobrightUrl("http://jobright.ai/jobs/info/123")).toBeNull();
    expect(canonicalJobrightUrl("https://jobright.ai/jobs/info/123/more")).toBeNull();
    expect(canonicalJobrightUrl("https://jobright.ai/jobs/info/123?tracking=yes"))
      .toBe("https://jobright.ai/jobs/info/123");
  });

  it("recognizes only explicit Jobright empty-result states", () => {
    expect(jobrightHasNoJobs("No jobs found. Try adjusting your filters.")).toBe(true);
    expect(jobrightHasNoJobs("No matching jobs for this search")).toBe(true);
    expect(jobrightHasNoJobs("Recommended jobs are loading")).toBe(false);
    expect(jobrightHasNoJobs("")).toBe(false);
  });

  it("extracts Jobright results that render after the initial document", async () => {
    document.body.innerHTML = "<main>Loading recommendations…</main>";
    expect(extractJobrightListings(document)).toEqual([]);
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        document.body.innerHTML = `
          <article data-testid="job-card">
            <a href="https://jobright.ai/jobs/info/delayed-123"><h2>Full Stack Engineer</h2></a>
            <p data-testid="company-name">Delayed Labs</p>
          </article>
        `;
        resolve();
      }, 5);
    });
    expect(extractJobrightListings(document)).toHaveLength(1);
  });
});
