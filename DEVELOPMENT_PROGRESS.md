# Development progress

Updated 27 December 2026. Phase 1 of 6 is complete. Phase 2 has begun: projects, tasks and boards work.

## Works now

| Area | Delivered |
|---|---|
| Accounts | Email invitations, sign-in, password reset and change, TOTP MFA with recovery codes, device list, sign-out |
| Organisations | Parent, subsidiaries, brands to any depth; departments; teams; archive and restore |
| People | Directory with search, profiles, several positions per person, reporting lines, invite, edit, suspend, reactivate, deactivate |
| Access | 15 built-in roles, custom roles, grants per organisation, department or team, expiry, no-escalation rules |
| Executive overview | Headcount by organisation and department, employment, work mode, structural gaps |
| Security | Sign-in attempts, live sessions, forced sign-out, append-only audit log, system health |
| Projects | Create, people with manager, member or viewer rights, owner, stage, health, dates, archive |
| Tasks | References such as EAT-4, type, priority, dates, estimate, several assignees, subtasks, dependencies, comments, history |
| Board and lists | Ten-status workflow enforced by the API, drag and drop, keyboard and touch menu, search and filters, My tasks |
| Delivery figures | For the CEO and Operations, by company. Every figure opens the list it counts |
| Interface | Shared design system, light and dark, phone layouts, organisation switcher |
| Delivery | Migrations, seed data, OpenAPI contract, first-owner command, Dockerfiles, Compose, three CI pipelines |

## Test results, 27 December 2026

Run on Windows 11, Node 24.24.

| Suite | Result |
|---|---|
| Backend unit | 27 passed |
| Backend API and database, real PostgreSQL | 79 passed, 24 of them new for projects and tasks |
| Frontend unit, admin unit | 12 and 6 passed |
| Browser, workspace | 7 passed |
| Browser, admin | 4 passed |
| Types, lint and builds, all three | Clean |
| `npm audit`, production dependencies | 0 vulnerabilities at the end of Phase 1. No dependency has been added since |

Phase 2 acceptance criteria covered by these tests so far: project privacy, simultaneous board moves,
circular dependencies, refused status changes, and dashboard figures matching their lists.

Automated WCAG checks run inside the browser tests, on every main screen in both themes. To check
the tests themselves, three access and session rules were deliberately broken in a copy; nine tests failed, as they should.
The browser results are from the built applications.

The last full backend run passed 105 of 106. The schema comparison test ran out of memory, and passed when its file was
run again by itself. Loading the sample projects into existing accounts was tried on a test database and is safe to repeat.

## Not verified

- **Docker images, Compose and the GitHub Actions pipelines have never been run.** Neither Docker nor a GitHub repository was available.
- **Email over SMTP** has not been sent to a real server. Messages were written to files.
- No load test, screen reader review or independent security review.

## Known limits

- Mandatory MFA for administrators is switched off for local use, at the owner's request, with
  `REQUIRE_MFA_FOR_PRIVILEGED=false`. The feature is still there and still tested. Production will not start without it.
- An administrator cannot yet reset someone's MFA. Needed before MFA is switched back on.
- The primary navigation shows only finished modules, so most sections of the brief are absent.
- Person pickers list the first 100 people of the chosen organisation. Replace with a search box before any company passes that.
- Removing a position does not remove roles held there. The screen says so; they are removed separately.
- Rate limits are per API instance until Redis arrives.
- In development mode, two workspace browser tests once timed out opening the sign-in page. A fresh start passed both
  and the page opened in under three seconds. The cause was not found. The computer had under 1 GB of memory free, which
  may be why. If pages hang, restart `scripts\dev.ps1`.
- Tests print a `client.query()` deprecation warning; its source has not been traced.
- `effect` and `mysql2` are overridden in the backend's `package.json` to patch advisories in Prisma's tooling. Remove when Prisma updates.
- Version control is local only. There is no copy on GitHub.
- The board refreshes every 15 seconds rather than instantly, until Phase 3.
- A project's workflow cannot be edited on screen yet, and the board loads every open task at once.
- Someone removed from a company keeps their projects until a manager removes them. Suspending or deactivating them ends all access.
- The full test run needs about 2.5 GB of free memory. With less, browsers and Prisma fail to start.

## Not started

Rest of Phase 2 (workflow editor, milestones, risks, budgets, labels, mentions, calendar and Gantt views,
sprints, daily reports) and Phases 3 to 6: chat, calls, meetings, notifications, calendar,
attendance, timesheets, leave, performance, approvals, documents, automation, AI, enterprise search,
integrations, single sign-on, exports, and Azure infrastructure. Order and acceptance criteria are in
[docs/BACKLOG.md](docs/BACKLOG.md).

## Next steps

1. Milestones and labels, then a calendar view.
2. Backlog, sprints, points and burndown.
3. Daily reports with manager review.
4. Administrator MFA reset, before MFA is switched back on.

## Picking this up again

Read `docs/ARCHITECTURE.md` and `docs/adr`, run `scripts\dev.ps1`, and copy the pattern in
`src/organisation/departments.service.ts` (or `src/projects/tasks.service.ts` for project data): resolve the scope, check, change, audit, all in one transaction.
