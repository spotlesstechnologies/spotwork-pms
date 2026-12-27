# SpotWork

The digital workplace for Spotless Technologies Ltd and its companies: SpotEat, SpotRide,
Spot OS and SpotCloud.

**Status: Phase 1 (foundation) is complete and Phase 2 (projects) is under way.** Working now:
accounts, organisations, staff records, roles, security, audit, projects, tasks, boards, calendar and daily reports. Sprints,
daily reports, chat, meetings and the rest are planned, not built. See [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md).

| Folder | What it is | Local address |
|---|---|---|
| [spotwork-frontend](spotwork-frontend) | Workspace for all staff | http://localhost:3000 |
| [spotwork-admin](spotwork-admin) | Portal for executives and administrators | http://localhost:3001 |
| [spotwork-backend](spotwork-backend) | API and database | http://localhost:4000/api/docs |
| [shared](shared) | Design system copied into both web applications | |

## Run it

On the Windows computer where it was first built, with nothing else installed:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

Anywhere else, with Node.js 24:

```sh
node scripts/dev.mjs
```

The first run installs dependencies, creates local secrets, starts PostgreSQL and loads fictional
people. Sign in with the password `Testing123!` as `ceo@spotwork.com`, `admin@spotwork.com` or
`employee@spotwork.com`. Multi-factor authentication is off locally for now; to turn it on, set
`REQUIRE_MFA_FOR_PRIVILEGED=true` in `spotwork-backend/.env` and restart. These accounts are
for local use only. Everyone else is `firstname@spotwork.example` with `violet-harbour-lantern-42`.

With Docker: copy `.env.docker.example` to `.env`, fill it in, `docker compose up --build`, then
create the first account as described in the [backend README](spotwork-backend/README.md).

### OneDrive

This folder is inside OneDrive, which would try to upload every installed dependency file. So
`dev.ps1` copies the source to `%LOCALAPPDATA%\spotwork-dev` and runs there. After editing, run
`scripts\sync.ps1` to send changes to the running servers. Moving the project to a folder such as
`C:\dev\spotwork` removes the need: use `node scripts/dev.mjs` there and edits apply directly.

## Test it

```sh
cd spotwork-backend  && npm test          # unit, then API tests on a throwaway PostgreSQL
cd spotwork-frontend && npm test
node scripts/dev.mjs --e2e                # then, in another terminal:
cd spotwork-frontend && npm run test:e2e  # and the same in spotwork-admin
```

Browser tests need a freshly started `--e2e` stack, because they enrol people in MFA. It uses ports
3100, 3101 and 4100, so it can run beside the development servers.

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) ·
[Security](docs/SECURITY.md) · [Design system](docs/DESIGN_SYSTEM.md) · [Backlog](docs/BACKLOG.md) ·
[Decisions](docs/adr)
