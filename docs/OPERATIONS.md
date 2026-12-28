# Running SpotWork

How to put SpotWork on a server, keep it healthy, and get it back after a disaster. What has not been tried yet is at the end. Read that first.

## Decide first

1. **Where it runs.** The files in `deploy/` are for one Linux server with Docker. 4 processors, 8 GB of memory and an encrypted disk are a sensible start: the virus scanner alone needs about 3 GB.
2. **Three names** that lead to it, all of one domain, such as `work.`, `admin.` and `api.` The sign-in cookie is only sent within one domain.
3. **A mail server.** Without one nobody can be invited.
4. **Where copies of the backups go.** A backup on the same server does not survive the loss of that server.
5. **A second step at sign-in.** SpotWork has none at the moment. Without it, one stolen administrator password opens everything that administrator can do. Decide this before real staff data goes in.

## The first start

```sh
git clone <your repository> spotwork && cd spotwork/deploy
cp .env.example .env && chmod 600 .env    # then fill it in
docker compose up -d --build
docker compose ps                          # all healthy; the scanner takes some minutes
docker compose exec backend node dist/cli/bootstrap-owner.js \
  --company "Spotless Technologies Ltd" --slug spotless --email you@example.com --first Ada --last Obi
```

The last command makes the first administrator, who gets an invitation by email. It refuses once anyone has an account. Never run the seed command `db:seed:dev` there: its passwords are in this repository.

## Two database roles

`migrate` and `backup` sign in as the owner of the tables. The API signs in as `spotwork_app`, which can read and write rows but cannot change tables, the audit log or its trigger. `migrate` sets that up at every release.

## Updating

```sh
docker compose run --rm backup node scripts/ops/backup.mjs
git pull
docker compose up -d --build
```

The new version waits until the database is updated. If the update of the database fails, the old API is already stopped: read `docker compose logs migrate`. To go back, see "Going back" in [AUDIT.md](AUDIT.md).

## Watching it

- **System health** in the admin portal shows background work, email, the virus scanner, free space, webhooks, automations and the last backup.
- `https://<api>/api/v1/health/checks` answers 200, or 503 with what is wrong. Let an uptime service ask it every few minutes with the header `Authorization: Bearer <MONITOR_TOKEN>`, and have that service send the alarm. It must run somewhere else: a server that is down cannot say so.
- `/api/v1/health/metrics` has figures for Prometheus. The proxy keeps it inside.
- `docker compose logs backend` has one line for each request, with an id that also appears in error messages. Sign-in details and calendar addresses are left out.

| It says | Do this |
|---|---|
| Background work: waiting | `docker compose restart backend`, then read its log |
| Email: could not be sent | Check `SMTP_URL`, and whether the password of the mail account was changed |
| Virus scanner: no answer | `docker compose restart clamav`. Uploads are refused until it answers |
| Space for files | Make the disk larger. Do not delete files by hand |
| Backup: hours ago | `docker compose logs backup` |

## Backups

Each night `backup` copies the database and new files to `BACKUP_DIR`, all of the same moment, while people go on working. It keeps the last 14. **A backup holds everything, private messages included.** Its disk must be encrypted, and few people should reach it.
Files that were deleted stay in the folder `files` of the backup. When something must really be gone, delete it there as well.

### Getting it back

Do this once before going live, and twice a year. Never into a database that is in use: the script refuses one that is not empty.

```sh
DATABASE_URL=postgresql://…/new_empty_database STORAGE_DIR=/new/folder \
  node scripts/ops/restore.mjs /srv/spotwork-backups/2027-01-31T02-00-00
```

It checks that the backup is undamaged, puts everything back, and compares every table, rule, index and file with what they were. Then run `migrate`, so that the API's role exists on the new server.
What was done after the last backup is lost: with one a night, up to a day of work. If that is too much, use a hosted PostgreSQL with point-in-time recovery.

## How long things are kept

| What | For how long |
|---|---|
| Notifications, runs of automations, conversations with SpotWork AI | 90 days after they were last used |
| Messages of webhooks | 30 days |
| Attempts to sign in, ended sessions, with their addresses and devices | 180 days. The last session of each person stays, so that a new device is noticed |
| Used or expired links for invitations and passwords | 30 days |
| Audit log | For ever. Decide with a lawyer how long it should be |
| Projects, tasks, messages, reports, leave, reviews | Until someone deletes them. **No rule exists for people who left.** Decide it with a lawyer, under the NDPA |

## If a secret gets out

| Secret | Do this |
|---|---|
| `JWT_SECRET` | Change it and restart. Everyone signs in again, and the secrets of webhooks and repositories must be entered anew on the other side |
| `APP_DB_PASSWORD` | Change it, then `docker compose up -d`. `migrate` sets the new one |
| `ANTHROPIC_API_KEY`, SMTP | Replace it at the provider, then here |
| Someone's password or device | Security in the admin portal: end their sessions, and send them a new link |

## A test under load

`node scripts/load-test.mjs --people 100 --seconds 60` against a system with test data only. It refuses any other computer unless told twice.

## Not tried yet

**Tried, on a Windows computer with the official PostgreSQL 18.4:**

- A backup restored into an empty database: 120 tables and 25 files, all identical. A damaged backup, a database that was not empty and a missing trigger were each noticed.
- The API running as `spotwork_app`, and all 393 server tests on PostgreSQL 18.
- 100 people at once for 25 seconds, each opening something every one to three seconds: 1,137 requests, none failed. Half were answered within 36 ms, 95% within 521 ms. With 30 people those were 20 and 81 ms. The database, the API and the test shared one laptop with 7 GB of memory and little data in it, so this shows no obvious weakness, not what your server can carry. It did not cover live messages, calls or uploads.

**Never tried:**

- Everything in `deploy/`, and the Docker images. There was no Docker here. Expect to correct something at the first start, so do that with test data.
- Certificates, a real mail server, the real virus scanner, a real uptime service.
- A restore on another computer, or of a large database.
