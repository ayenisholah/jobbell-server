import { describe, expect, it } from "vitest";
import { parseAlertEmail } from "@/lib/connectors/email";

describe("parseAlertEmail", () => {
  it("accepts allowlisted job-alert senders", () => {
    const raw = [
      "From: alerts@jobalerts.linkedin.com",
      "Subject: Job alert: Full Stack AI Engineer at Acme",
      "Message-ID: <one@example>",
      "",
      "<p>Remote worldwide. US-based company. 20-100 employees.</p>",
      "<a href=\"https://www.linkedin.com/jobs/view/123?trk=email\">View job</a>",
    ].join("\r\n");
    const jobs = parseAlertEmail(raw, new Date("2026-07-30T12:00:00Z"));
    expect(jobs).toHaveLength(1);
    expect(jobs[0].timestampConfidence).toBe("EMAIL_RECEIVED");
    expect(jobs[0].companyCountry).toBe("US");
  });

  it("rejects untrusted senders", () => {
    const raw = "From: alerts@evil.test\r\nSubject: Job\r\n\r\nhttps://evil.test/jobs/1";
    expect(parseAlertEmail(raw, new Date())).toEqual([]);
  });

  it("rejects a sender that fails mailbox authentication", () => {
    const raw = [
      "From: alerts@linkedin.com",
      "Authentication-Results: mx.google.com; spf=fail smtp.mailfrom=linkedin.com; dkim=fail",
      "Subject: Job alert: AI Engineer",
      "",
      "Remote worldwide https://linkedin.com/jobs/view/123",
    ].join("\r\n");
    expect(parseAlertEmail(raw, new Date())).toEqual([]);
  });
});
