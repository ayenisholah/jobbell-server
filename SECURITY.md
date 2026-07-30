# Security policy

## Reporting

Do not open a public issue for a suspected vulnerability or exposed credential. Use GitHub's private vulnerability reporting feature for this repository.

## Operator responsibilities

Never commit `.env`, Telegram tokens, database passwords, mailbox credentials, job-board credentials, cookies, Chrome profiles, database exports, logs containing secrets, or screenshots of authenticated sessions.

Use a dedicated unprivileged operating-system account and a dedicated PostgreSQL role and database. The application connects to PostgreSQL through loopback. No application, PostgreSQL, VNC, or Chrome debugging port should be reachable from the public internet.

The Telegram source repository is public, but a deployed bot is private. `TELEGRAM_OWNER_ID` authorizes exactly one account. Rotate the bot token immediately if it appears in Git history, terminal sharing, logs, screenshots, or chat.

The persistent Chrome profile is credential-equivalent data. Restrict it to the service account, exclude it from general backups unless the backup is encrypted, and stop the scanner before opening it interactively.

JobBell does not bypass access controls. If a board presents verification, CAPTCHA, login, or access-denied content, leave that source paused and use an authorized public or email source instead.
