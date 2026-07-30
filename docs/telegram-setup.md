# Telegram setup

Create a bot through Telegram's official BotFather account and copy the resulting bot token into the private runtime environment as `TELEGRAM_BOT_TOKEN`. Do not put the token in GitHub variables, documentation, shell history, screenshots, or issue reports.

Determine the numeric Telegram user ID of the one account that will own this deployment and assign it to `TELEGRAM_OWNER_ID`. A username is not an authorization boundary and is intentionally not accepted in its place.

Start JobBell and open a private conversation with the bot from the configured owner account. The `/start` command binds that private chat and enables alerts. The service ignores groups, channels, and every other account. `/status` reports whether delivery is active, how many sources are enabled, how many sources have errors, and how many alerts are queued. `/pause` retains newly queued matches without sending them; `/resume` releases the queue.

Long polling uses outbound HTTPS to Telegram. Do not configure a webhook. On startup JobBell removes any previously configured webhook, registers the five supported commands, and begins polling. The VPS firewall therefore needs no inbound exception for JobBell.

If the token is rotated, update the private environment and restart the process. If ownership changes, update `TELEGRAM_OWNER_ID`, restart, and send `/start` from the new owner account. This replaces the stored private-chat binding.
