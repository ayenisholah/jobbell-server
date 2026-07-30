# JobBell Server

JobBell Server is a private, single-owner job scanner with a Telegram interface. It collects jobs from public feeds, supported applicant-tracking systems, an optional email inbox, and manually authenticated browser searches. New matches are deduplicated, evaluated against an owner-defined policy, and sent to one private Telegram chat.

This repository contains no dashboard, browser client, public API, webhook, deployment scripts, or executable VPS configuration. Telegram commands are received through outbound long polling, so the service does not need a domain, TLS certificate, Nginx, or an internet-facing application port.

## Telegram commands

- `/start` connects the owner's private chat.
- `/status` reports alert, source, and delivery health.
- `/pause` stops delivery while scanning continues.
- `/resume` resumes delivery of queued alerts.
- `/help` displays the command list.

Only the numeric account configured as `TELEGRAM_OWNER_ID` is accepted. Messages from every other Telegram account and from groups are ignored.

## Requirements

Use Node.js 24 and PostgreSQL 16 or newer. Google Chrome Stable is required only for authenticated browser collectors. Copy `.env.example` to `.env`, replace every required placeholder, install dependencies with `npm ci`, apply the database migration with `npm run db:migrate`, and build with `npm run build`.

Start the production process with `npm start`. On first contact, send `/start` to the bot from the configured owner account. The first complete scan of each source establishes a silent baseline; later scans can create notifications.

## Administration

The owner-facing Telegram interface intentionally remains small. VPS-side administration is available through `npm run admin -- ...`.

Use `status` for overall health and `source list` for source identifiers. Source actions are `source enable`, `source disable`, and `source scan`, followed by an exact source ID or name. Add a public ATS source with `source add`, a provider name (`greenhouse`, `lever`, or `ashby`), a display name, a board token, and an optional company name.

Use `policy show`, `policy apply` with a JSON path, or `policy reset`. [The policy example](config/policy.example.json) documents the accepted shape.

## Documentation

- [Telegram setup](docs/telegram-setup.md)
- [VPS setup](docs/vps-setup.md)
- [Operations and upgrades](docs/operations.md)
- [Job sources and filtering](docs/job-sources.md)
- [Manual browser login and VNC tunnel](docs/vnc-login.md)
- [Backups and recovery](docs/backups.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Security policy](SECURITY.md)

## Development

Run `npm run dev` for the TypeScript service, `npm test` for unit tests, `npm run typecheck` for static type checking, `npm run lint` for linting, and `npm run build` for production bundles. Tests do not require real Telegram credentials or a running database unless an integration test explicitly opts into them.

## Safety boundaries

JobBell does not automate passwords, two-factor authentication, CAPTCHA solving, proxy rotation, or applications. Authenticated browser collectors reuse a profile created through a manual operator login. Keep that profile, the database, `.env`, mailbox credentials, and Telegram token outside Git.

Licensed under the [MIT License](LICENSE).
