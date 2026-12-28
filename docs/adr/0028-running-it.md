# 0028: Running SpotWork

Accepted, December 2026. How it is done is in [OPERATIONS.md](../OPERATIONS.md); this is why.

## One server first

The files in `deploy/` are for one Linux server with Docker. That is enough for a company of this size, and everything on it is standard: PostgreSQL, a folder of files, a proxy. Moving to Azure later means moving a backup.

## The API does not own its tables

It signs in as `spotwork_app`, which reads and writes rows but cannot change tables, or edit or remove audit records. Only the update job and the backup sign in as the owner.

## A backup that cannot be restored is not one

- The database and the list of files come from the same moment, without stopping anyone's work.
- Restoring compares every table, constraint, index, trigger and function, and every file, with what was noted when the backup was made. It refuses a damaged backup, and a database that is not empty.
- Backups are not encrypted by SpotWork. The disk has to be.

## Saying when something is wrong

The checks tell "wrong", "worth a look" and "not in use" apart, so that a service nobody set up is not an alarm. SpotWork does not send its own alarms: a server that is down cannot. A service elsewhere asks `/health/checks`.

## Personal data

- Each person can download what SpotWork holds about them, after typing their password. What others wrote about them is in it only where the screens show it to them too.
- Records of signing in go after 180 days. The audit log stays.
- What happens to the records of someone who left is not decided here. It needs the owner and a lawyer.
