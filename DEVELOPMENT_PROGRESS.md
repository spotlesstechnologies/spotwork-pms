# Development progress

Updated 27 December 2026. Phase 1 of 6 is complete.

## Works now

| Area | Delivered |
|---|---|
| Accounts | Email invitations, sign-in, password reset and change, TOTP MFA with recovery codes, device list, sign-out |
| Organisations | Parent, subsidiaries, brands to any depth; departments; teams; archive and restore |
| People | Directory with search, profiles, several positions per person, reporting lines, invite, edit, suspend, reactivate, deactivate |
| Access | 15 built-in roles, custom roles, grants per organisation, department or team, expiry, no-escalation rules |
| Executive overview | Headcount by organisation and department, employment, work mode, structural gaps |
| Security | Sign-in attempts, live sessions, forced sign-out, append-only audit log, system health |
| Interface | Shared design system, light and dark, phone layouts, organisation switcher |
| Delivery | Migrations, seed data, OpenAPI contract, first-owner command, Dockerfiles, Compose, three CI pipelines |

## Test results, 27 December 2026

Run on Windows 11, Node 24.24.

| Suite | Result |
|---|---|
| Backend unit | 27 passed |
| Backend API and database, real PostgreSQL | 55 passed |
| Frontend unit, admin unit | 6 and 6 passed (the same redirect-safety test in each) |
| Browser, workspace | 5 passed |
| Browser, admin, including invite-to-suspension across both applications | 4 passed |
| Types, lint and builds, all three | Clean |
| `npm audit`, production dependencies, all three | 0 vulnerabilities |

Automated WCAG checks run inside the browser tests, on every main screen in both themes. To check
the tests themselves, three access and session rules were deliberately broken in a copy; nine tests failed, as they should.
The browser results are from the built applications.

## Not verified

- **Docker images, Compose and the GitHub Actions pipelines have never been run.** Neither Docker nor a GitHub repository was available.
- **Email over SMTP** has not been sent to a real server. Messages were written to files.
- No load test, screen reader review or independent security review.

## Known limits

- Mandatory MFA for administrators is switched off for local use, at the owner's request, with
  `REQUIRE_MFA_FOR_PRIVILEGED=false`. The feature is still there and still tested. Production will not start without it.
- An administrator cannot yet reset someone's MFA. First item of Phase 2.
- The primary navigation shows only finished modules, so most sections of the brief are absent.
- Person pickers list the first 100 people of the chosen organisation. Replace with a search box before any company passes that.
- Removing a position does not remove roles held there. The screen says so; they are removed separately.
- Rate limits are per API instance until Redis arrives.
- In development mode, two workspace browser tests once timed out opening the sign-in page. A fresh start passed both
  and the page opened in under three seconds. The cause was not found. The computer had under 1 GB of memory free, which
  may be why. If pages hang, restart `scripts\dev.ps1`.
- Tests print a `client.query()` deprecation warning; its source has not been traced.
- `effect` and `mysql2` are overridden in the backend's `package.json` to patch advisories in Prisma's tooling. Remove when Prisma updates.
- Not in version control: Git was not installed. Run `git init` before Phase 2.

## Not started

Phases 2 to 6: projects, tasks, agile, daily reports, chat, calls, meetings, notifications, calendar,
attendance, timesheets, leave, performance, approvals, documents, automation, AI, enterprise search,
integrations, single sign-on, exports, and Azure infrastructure. Order and acceptance criteria are in
[docs/BACKLOG.md](docs/BACKLOG.md).

## Next steps

1. Administrator MFA reset.
2. Phase 2 schema: workflows, projects, tasks.
3. Project and task API with the same scope rules, then list and board views.

## Picking this up again

Read `docs/ARCHITECTURE.md` and `docs/adr`, run `scripts\dev.ps1`, and copy the pattern in
`src/organisation/departments.service.ts`: resolve the scope, check, change, audit, all in one transaction.
