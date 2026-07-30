# Backups and recovery

Back up PostgreSQL before upgrades and on a schedule appropriate to the value of the job history. Encrypt backups at rest, restrict them to the operator, and test restoration into an isolated database. A database export can contain Telegram identifiers, source URLs, job data, and operational errors even though it does not contain the bot token.

Keep a separately protected copy of the private runtime environment. Never place it in the repository or an unencrypted general-purpose backup.

The Chrome profile contains active website sessions and must be treated like a credential. Prefer recreating it through manual login. If it must be backed up, stop JobBell first, encrypt the backup, tightly restrict access, and never restore it onto an untrusted machine.

To recover, provision a clean service account and database, restore the database, restore or recreate the private environment, install and build the matching application version, apply only required migrations, and start the process. Recreate the browser profile manually if it was not backed up. Confirm the Telegram owner ID before sending `/start`.
