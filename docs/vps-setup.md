# VPS setup

Use a maintained Ubuntu LTS VPS with enough memory for PostgreSQL and one Chrome process. Create a dedicated, unprivileged service account such as `jobbell`. Disable direct root login, require SSH keys, keep the operating system patched, and permit inbound SSH only from trusted networks where practical.

Install Node.js 24 from a trusted distribution channel, PostgreSQL, Google Chrome Stable, Xvfb, a lightweight X11 window manager such as Fluxbox, x11vnc, and PM2. Chrome and the virtual display packages are optional when browser collectors are not used. Do not install Nginx or Certbot for JobBell; long polling does not expose an HTTP service.

Create a PostgreSQL role and database dedicated to JobBell. Give the role ownership of that database but no superuser, role-creation, database-creation, or replication privileges. Bind PostgreSQL to loopback and use a strong generated password in the private `DATABASE_URL`.

Place the repository under the service account and create a private runtime environment from `.env.example`. Restrict the environment file and Chrome profile directory so only the service account can read them. Install locked dependencies, apply the committed Prisma migration, build the service, and run the validation commands before the first start.

Run the built service under PM2 as one process with automatic restart enabled. Configure PM2 through the operator's normal command interface; this repository intentionally does not ship an ecosystem file. Save the PM2 process list and enable the PM2 startup integration for the service account.

The firewall should expose only SSH and any unrelated services intentionally hosted on the VPS. JobBell, PostgreSQL, VNC, X11, and Chrome debugging interfaces remain private. Confirm this from a separate machine before entering any credentials.

After startup, send `/start` from the configured Telegram owner, check `/status`, and inspect the service log. The default public sources are created automatically. The first successful scan of each source establishes a baseline without flooding the owner with historical jobs.
