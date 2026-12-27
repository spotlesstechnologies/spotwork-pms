# Development progress

Updated 27 December 2026. Phase 1 of 6 is complete. Phase 2 has begun: projects, tasks, boards,
milestones, labels, sprints, the calendar, timelines and daily reports work.

## Works now

| Area | Delivered |
|---|---|
| Accounts | Email invitations, sign-in, password reset and change, device list, sign-out |
| Organisations | Parent, subsidiaries, brands to any depth; departments; teams; archive and restore |
| People | Directory with search, profiles, several positions per person, reporting lines, invite, edit, suspend, reactivate, deactivate |
| Access | 15 built-in roles, custom roles, grants per organisation, department or team, expiry, no-escalation rules |
| Executive overview | Headcount by organisation and department, employment, work mode, structural gaps |
| Security | Sign-in attempts, live sessions, forced sign-out, append-only audit log, system health |
| Projects | Create, people with manager, member or viewer rights, owner, stage, health, dates, archive |
| Tasks | References such as EAT-4, type, priority, dates, estimate, several assignees, subtasks, dependencies, comments, history |
| Board and lists | Ten-status workflow enforced by the API, drag and drop, keyboard and touch menu, search and filters, My tasks |
| Workflow editor | Managers add, rename, reorder and delete statuses, and choose the moves allowed. Tasks in a deleted status move with it |
| Milestones and labels | Per project, run by its managers. Progress per milestone; filters on the board and list |
| Checklists and mentions | Steps inside a task, with who ticked them. Typing @ in a comment names someone in the project, who sees it on Home |
| Risks and budgets | Risks by likelihood and impact, with an owner and review date, and a list across projects for leaders. Budget and costs, for managers only |
| Backlog and sprints | Ordered backlog, points, one running sprint per project, burndown, and a fixed record of each completed sprint |
| Calendar | Month view of due dates and milestones, for one project, my work, or everything I can see. A list on phones |
| Timeline | Bars for tasks and milestones with the lines between tasks that wait for each other, and one chart of every open project. Each has a table behind it |
| Daily reports | Tasks filled in automatically, late and missing reports, comments, approve or ask for changes, daily summary for leaders |
| Delivery figures | For the CEO and Operations, by company. Every figure opens the list it counts. Twelve weeks of tasks created, finished and still open on the Executive overview |
| Interface | Shared design system, light and dark, phone layouts, organisation switcher |
| Delivery | Migrations, seed data, OpenAPI contract, first-owner command, Dockerfiles, Compose, three CI pipelines |

## Test results, 27 December 2026

Run on Windows 11, Node 24.24.

| Suite | Result |
|---|---|
| Backend unit | 28 passed |
| Backend API and database, real PostgreSQL | 155 passed |
| Frontend unit, admin unit | 48 and 6 passed |
| Browser, workspace | 18 passed |
| Browser, admin | 4 passed |
| Types, lint and builds, all three | Clean |
| `npm audit`, production dependencies | 0 vulnerabilities at the end of Phase 1. No dependency has been added since |

Phase 2 acceptance criteria covered by these tests so far: project privacy, simultaneous board moves,
circular dependencies, refused status changes, report privacy and review, completed sprints that never change, and dashboard figures matching their lists.

Automated WCAG checks run inside the browser tests, on every main screen in both themes. To check
the tests themselves, three access and session rules were deliberately broken in a copy; nine tests failed, as they should.
The browser results are from the built applications.

An earlier browser run failed three tests. One was a real fault, now fixed: the
burndown chart pushed the page sideways when the window narrowed. The other two, a browser crash and an accessibility scan
that ran out of time, happened while the computer was short of memory, and passed when both suites were run again.

The update to sprints and password-only sign-in was rehearsed on a test database that already held projects and someone
enrolled in MFA. Only the MFA records went, that person signed in with their password, and repeating the update is harmless.

## Not verified

- **Docker images, Compose and the GitHub Actions pipelines have never been run.** Neither Docker nor a GitHub repository was available.
- **Email over SMTP** has not been sent to a real server. Messages were written to files.
- No load test, screen reader review or independent security review.

## Known limits

- **Sign-in is by password alone.** Multi-factor authentication was removed at the owner's request on 27 December 2026,
  though the brief asks for it. See docs/SECURITY.md for what that means before real staff data goes in.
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
- Managers are not notified when a report is sent or late; they see it on Home and in Daily reports. Notifications are Phase 3.
- Files cannot be attached to daily reports until file storage arrives in Phase 3. Links can be pasted.
- Reports are expected Monday to Friday from active staff who have a manager. Holidays and leave are not known until Phase 4.
- An unsent report is lost if the page is closed. Reports can be written up to seven days late.
- Tasks cannot be dragged to another day on the calendar, nor bars on the timeline. Clicking a bar opens a form for its dates.
- The trends count tasks as they stand now. A task that was finished and then reopened counts as open all along.
- Sprints cover one project, and one runs at a time. Tasks move between sprints through a menu, not by dragging.
- A sprint does not complete itself on its last day; a manager completes it. Epics and releases do not exist.
- People mentioned in a comment see it on Home, but are not told by email or on their phone until notifications arrive in Phase 3. Comments cannot be edited, and descriptions cannot mention anyone.
- Checklist items stay in the order they were added.
- Budgets hold one currency each, with no exchange rates, so there is no company total. Costs are typed in, not taken from an accounting system.
- The board loads every open task at once.
- A workflow status that holds tasks cannot change between open, finished and cancelled. Add another status and delete the old one.
- Someone removed from a company keeps their projects until a manager removes them. Suspending or deactivating them ends all access.
- The full test run needs about 2.5 GB of free memory. With less, browsers and Prisma fail to start.

## Not started

Rest of Phase 2 (templates, watchers, epics, releases and repeating tasks) and Phases 3 to 6: chat, calls, meetings, notifications, calendar,
attendance, timesheets, leave, performance, approvals, documents, automation, AI, enterprise search,
integrations, single sign-on, exports, and Azure infrastructure. Order and acceptance criteria are in
[docs/BACKLOG.md](docs/BACKLOG.md).

## Next steps

1. Project templates, watchers, epics, releases and repeating tasks, which complete Phase 2.
2. Phase 3: chat, notifications, file storage, calls and meetings.

## Picking this up again

Read `docs/ARCHITECTURE.md` and `docs/adr`, run `scripts\dev.ps1`, and copy the pattern in
`src/organisation/departments.service.ts` (or `src/projects/tasks.service.ts` for project data): resolve the scope, check, change, audit, all in one transaction.
