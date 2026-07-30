# Troubleshooting

If the bot does not answer, confirm that PM2 reports one running process, the token belongs to the intended bot, the VPS can reach Telegram over outbound HTTPS, and the sender's numeric ID exactly matches `TELEGRAM_OWNER_ID`. Groups and non-owner accounts are intentionally ignored. A stale webhook is removed automatically at startup.

If `/status` reports no connected chat, send `/start` privately from the authorized owner. If alerts are paused, use `/resume`. Delivery failures caused by Telegram rejecting the chat pause delivery automatically and appear in the administration status.

If a source has an error, inspect its latest message with the CLI. Validate public board identifiers and URLs before scheduling an immediate retry. Leave challenged browser sources disabled; do not repeatedly retry verification pages.

If Chrome will not start, verify the installed executable path, profile ownership, free memory, shared-memory capacity, and that no interactive process is using the same profile. Never repair a profile while the scanner is running.

If migrations fail, stop the application, preserve the complete error, and verify database connectivity and role ownership. Do not edit an already applied migration. Restore the pre-upgrade backup if the database is left in an uncertain state.

If email collection is inactive, confirm that both IMAP user and password are present, the mailbox and server values are correct, and the provider allows the chosen authentication method. Use a dedicated mailbox or app password rather than a primary account password.
