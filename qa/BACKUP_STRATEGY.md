# Backups: what exists, what to do, how to restore

**Today there is no backup of the live database or of the uploaded files.** The project's backup list is empty, and
Supabase's Free plan does not include any. If the project is deleted or damaged, the data is gone.

**Recommendation**

1. **Now, free of charge:** switch on the prepared daily copy (below). It is written and rehearsed, but **not active**.
2. **When the first customers pay:** move to Supabase Pro (from $25 a month) for its own daily backups, and keep the
   external copy as well, because deleting a project deletes Supabase's backups with it.
3. **Point-in-time recovery** (about $100 a month more) only when losing a day of work is not acceptable.

Nothing was activated, bought or exported. Everything below was tried with invented data on this computer only.

## Options

| | Copies | Can lose at most | Files included | Cost per month |
|---|---|---|---|---:|
| Free plan as it is | none | everything | no | $0 |
| **Prepared daily copy** | 14 daily, 8 weekly, 6 monthly | 1 day (files: 1 week) | **yes** | $0 up to 10 GB |
| Supabase Pro | daily, kept 7 days | 1 day | **no**, only their names | from $25 |
| Pro + point-in-time recovery | any moment of the last 7 days | about 2 minutes | no | about $130 in Supabase's example |
| Manual copy | when somebody remembers | since the last one | if done | $0 |

Other limits of the Free plan: a project with little activity for 7 days is paused (it can be restored for one year), and
5 GB of outgoing data a month, which backups use too. A database copy was 0.3 MB in the rehearsal; a weekly copy of the
files is what will grow. Above roughly 1 GB of files, copy only new ones or move to Pro (250 GB).

## The prepared solution

| File in [ops/backup](../ops/backup) | Purpose |
|---|---|
| `backup.sh` | Dumps roles, structure and data, adds a checksum of every table, encrypts the result |
| `manifest.sql` | The checksums, scheduled jobs, policies and triggers, to compare before and after |
| `files.mjs` | Copies the uploaded files out and back, and compares their content |
| `restore.sh` | Restores into an empty project and proves that it is identical |
| `saleem-backup.workflow.yml` | The daily schedule. A template: GitHub does not run it from this folder |

**This repository is public, so backups must never run in it or be stored in it.** They contain email addresses and
password hashes. The template checks this and refuses to run in a public repository. The machine that makes backups only
holds the public key, so it cannot read them; the private key stays with you.

### To switch it on (about 30 minutes, needs your approval)

1. Create a **private** GitHub repository, for example `saleem-backups`. Copy in `backup.sh`, `manifest.sql` and
   `files.mjs` (same folder), and the template as `.github/workflows/backup.yml`.
2. Create a private storage bucket at Cloudflare R2 (10 GB free, a payment card is required) or Backblaze B2 (10 GB
   free), and an access key limited to that bucket.
3. On your own computer, create the key pair. Keep `key.pem` in a password manager **and** in one offline place. Without
   it no backup can be read:
   `openssl req -x509 -newkey rsa:3072 -nodes -days 3650 -subj /CN=saleem-backup -keyout key.pem -out cert.pem`
4. In the private repository: variable `BACKUP_CERT` (content of `cert.pem`); secrets `SUPABASE_DB_URL` (the *session
   pooler* address), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DEST_ACCESS_KEY_ID`, `DEST_SECRET_ACCESS_KEY`,
   `DEST_ENDPOINT`, `DEST_BUCKET`.
5. Start it once by hand, then restore that copy as below. **A backup that was never restored is not yet a backup.**

GitHub emails the owner when a run fails. Old copies are deleted only after a new one has arrived. GitHub's free
allowance is about 2,000 minutes a month; a run takes a few minutes.

## Restoring

1. Create a new Supabase project. Apply this repository's migrations up to the version named in the backup.
2. `DB_URL=… BACKUP_KEY=key.pem CONFIRM_TARGET=<host:port> bash ops/backup/restore.sh <file>`. It refuses a project that
   already has users or stands on another migration, and changes everything or nothing.
3. `node ops/backup/files.mjs upload <folder>`.
4. By hand, because no backup holds them: Edge Functions (deploy), their secrets, Auth settings (addresses, email
   sender, templates), and two Vault secrets, `project_url` and `cleanup_cron_secret`. Without those two, the clean-up of
   media and the webhooks do nothing.
5. Point the website at the new project, deploy, run `scripts/smoke-production.mjs`. Everybody signs in again; passwords
   keep working.

**Why not simply load the official dump?** It leaves out the eight scheduled jobs, the trigger that creates a profile for
each new user, the policies on uploaded files and the migration history. Restored alone, the site would look healthy
while sign-up, clean-up and reminders were broken. The migrations create all of these, so they come first.

## The rehearsal (24 December 2026, isolated local database, invented data)

| Step | Result |
|---|---|
| Backup | one encrypted file, 0.3 MB |
| Restore without naming the target, or into a database with users | refused, nothing changed |
| Database wiped, rebuilt from all 75 migrations, restored | 9 seconds |
| Comparison | **72 tables, 8 scheduled jobs, all policies and triggers identical** |
| Demo sign-in afterwards | works |
| Uploaded files out, deleted, back, compared by content | **45 files (4.2 MB): 3 deleted files noticed, put back, all 45 identical**; a second copy run downloads nothing |

**Not rehearsed:** a hosted project, the GitHub schedule and the external bucket, because that needs your approval and
accounts. Expect one to two hours for a real restore, mostly for step 4. This is an estimate.

## Decisions for you

- **How long to keep copies.** A deleted account stays in old copies for up to six months. Say so in the privacy policy,
  or shorten the period.
- **Where to keep them.** R2 and B2 store data outside Saudi Arabia, as the live database does. That is a legal question.

## Sources (read 24 December 2026)

[Supabase backups](https://supabase.com/docs/guides/platform/backups) ·
[Pricing](https://supabase.com/pricing) ·
[Point-in-time recovery](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery) ·
[Backup and restore with the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) ·
[Scheduled backups; warning about public repositories](https://supabase.com/docs/guides/deployment/ci/backups) ·
[Paused projects](https://supabase.com/docs/guides/platform/free-project-pausing) ·
[Outgoing data](https://supabase.com/docs/guides/platform/manage-your-usage/egress) ·
[Cloudflare R2 prices](https://developers.cloudflare.com/r2/pricing/) ·
[Backblaze B2 prices](https://www.backblaze.com/cloud-storage/pricing) ·
[GitHub Actions allowance](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
