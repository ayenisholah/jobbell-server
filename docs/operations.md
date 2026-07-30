# Operations and upgrades

## Routine operation

Use `/status` for the owner-visible summary and the administration CLI's `status` and `source list` operations for detailed VPS checks. Review PM2 logs for polling failures, source-specific errors, and delivery retries. One failed source does not stop other collectors.

Pause alerts through Telegram when delivery should stop temporarily. Scanning and deduplication continue, and fresh matches remain queued. Disable an individual source through the CLI when it repeatedly fails or should no longer be queried.

Use the CLI's immediate-scan operation after correcting a source. Browser sources should remain paused until the manual session has been validated and the saved results URL is correct.

## Upgrade procedure

Take a PostgreSQL backup and record the current commit before changing the installation. Fetch the desired release, install exactly the lockfile dependencies, run linting, type checking, tests, and the production build, then apply Prisma migrations. Stop the current PM2 process only after validation succeeds, start the new build with the same private environment, and check Telegram status and logs.

Keep the previous release available until the new process completes Telegram polling and at least one source scan. Application rollback is safe only when the old version is compatible with every migration already applied. Restore the database backup when a migration is not backward-compatible.

## Process shutdown

Send a normal termination signal through PM2. JobBell stops requesting new Telegram updates, exits its scan loop, closes the shared browser, and disconnects from PostgreSQL. Do not forcibly kill the process during a database migration or while the Chrome profile is being used interactively.

## No automated deployment

The GitHub workflow validates changes but never logs into a VPS and never deploys a release. VPS credentials and runtime secrets do not belong in this public repository. Operators remain responsible for reviewing and installing each version.
