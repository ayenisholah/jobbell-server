# Job sources and filtering

JobBell creates We Work Remotely, Remote OK, and optional email sources on first start. The email collector stays inert until valid IMAP credentials are present.

Greenhouse, Lever, and Ashby boards can be added with the administration CLI. Supply the provider's public board identifier, a unique local name, and the company name. Jobs may also cause a recognized direct applicant-tracking board to be discovered automatically.

LinkedIn, Jobright, Wellfound, Indeed, and Remote.co are represented as authenticated browser source types. They require an operator-created saved search and a persistent Chrome profile. Availability depends on the site's terms, account permissions, and network acceptance. A verification, login, CAPTCHA, or access-denied response is a source failure, not an invitation to bypass the restriction.

Each source has an independent schedule, baseline, lock, failure count, and error. The minimum supported scan interval is ten minutes. Disabling one source does not affect the others.

The matching policy supports include and exclude terms across title, company, location, description, and source name. It also supports a remote-only requirement and an optional maximum posting age. An empty example policy allows all structurally valid jobs. Apply policy JSON through the CLI; JobBell validates it before storage and re-evaluates existing jobs.

The first complete source scan is a baseline. Previously published jobs older than the freshness window are not delivered from that first scan. Later newly observed matches are queued once, even if several sources report the same role.
