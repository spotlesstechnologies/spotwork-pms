# Audit of SpotWork against the Unified Enterprise brief

27 December 2026, on the branch `redesign`. Section numbers are those of the brief. "Partly" means that what exists works; the
missing parts are named and are not shown in the interface.

## Inventory

| § | Area | State | Works | Missing |
|---|---|---|---|---|
| 5–7 | Design system, shell, navigation | Done, after the owner's prototype | Navy sidebar in sections, white top bar, light and dark, phone layouts | Menu entries for modules that do not exist yet |
| 8 | Home dashboard | Done but for the AI panel | Banner, five figures, projects, status ring, schedule, calendar, tasks, activity, what is coming up, quick actions, own arrangement | AI panel (Phase 6), resizing panels |
| 9 | Create menu | Partly | Task, project, meeting, message, channel, daily report | Documents, forms, requests: no module yet |
| 10–11 | Organisations, roles and access | Done | Companies to any depth, departments, teams, 15 roles, custom roles, scoped and expiring grants | Time-limited access requests |
| 12 | CEO overview | Partly | Delivery, status, trends, people, gaps, activity, drill-down | Revenue and expenses (no source connected), approvals, exports |
| 13 | Head of Operations | Partly | Same delivery screens, limited to their companies | A dashboard of its own |
| 14 | My work | Partly | Assigned, created, watched, by day and by state | Personal notes, focus time |
| 15 | Activity centre | Partly | Activity in projects, notifications with choices | Snooze, save and archive notifications, filters by kind |
| 16 | Projects | Partly | Members, milestones, risks, budgets, templates, health, favourites, timeline, roadmap, overview with written updates, files, discussion, workload, saved views | Portfolios, objectives, dependencies between projects |
| 17–18 | Tasks and workflow | Partly | Subtasks, dependencies, checklists, labels, watchers, repeats, files, history, workflow editor, side panel, copies, many changed at once | Rich text, custom fields, actual hours, approval gates, escalation |
| 19 | Agile centre | Partly | Backlog, sprints, points, burndown, velocity, epics, releases | Test cases, burnup, cycle and lead time, GitHub and GitLab |
| 20–21 | Channels and chat | Partly | Public, private, project and announcement channels, threads, reactions, mentions, pins, search, voice notes, read receipts | Channel tabs, files and tasks of a channel, scheduled messages, polls |
| 22 | Calls and meetings | Partly | A page of meetings, invitations, Join for a link to a call elsewhere | Calls in SpotWork itself. Needs a media server |
| 23 | Calendar | Partly | Month, events, invitations, availability, repeats, reminders | Day and week views, rooms, exchange with Google and Outlook |
| 24–28 | Documents, wiki, whiteboards, notes, forms | **Missing** but for one page | A list of every file one may open, with search | Writing documents, folders, versions, and all the rest |
| 29 | Directory | Partly | Search, profiles, reporting line | Chart of the organisation, skills, pictures of people |
| 30 | Self-service | Partly | Own profile, devices, notification choices | Leave, attendance, timesheets, payslips |
| 31 | Daily reports | Done | Automatic task list, review, missing and late reports, summary | |
| 32–33 | Approvals, goals and performance | **Missing** | | |
| 34 | Analytics | Partly | Trends, delivery, report compliance, burndown | Report builder, exports, forecasts |
| 35–37 | Automation, AI, integrations | **Missing** | | |
| 38 | Search | Partly | Projects, tasks, people, files, pages and actions together; messages in Chat | Words inside files, filters |
| 39 | Notifications | Done | In the app, email, browser, by topic | |
| 40–41 | Personalisation, shortcuts | Partly | Theme, Home arrangement, favourites, recent, shortcuts that can be switched off | Text size, language, choosing own shortcuts |
| 44–45 | Administration and security | Partly | Audit log, sessions, health, scoped access | Multi-factor sign-in (removed at the owner's request), single sign-on, retention |

## Elements that did nothing

None are known: every entry in the menu opens a working page, and the browser tests use the main controls of each. Modules that do not
exist are left out, not shown as empty pages.

## Differences from the design brief, before and after

| Before | Now |
|---|---|
| Petrol ink and white sidebar | Navy sidebar and white bar; navy and gold for administration |
| Eleven plain links | Links in four sections, favourites, recently opened |
| No search across SpotWork | `Ctrl K` finds records, pages and actions |
| Things created only on their own page | One Create menu, quick actions, and keys |
| "Hello" and a list of tasks | The full dashboard of section 8 without the AI panel |
| Content about 1,100 px wide | Up to 1,600 px, in three columns |

**The two reference pictures were not received.** The staff app follows the owner's prototype page instead, and the administration
portal the written design.

Some colours were made a step darker because, as listed, they fail the contrast the brief also asks for: quiet text,
green, amber and red used as text are darker than the same colours in charts.

## Known technical issues

- The board loads every open task at once, and refreshes every 15 seconds.
- Chat search reads every message it may search. It needs a text index in a few years.
- Limits on requests are counted by each API server alone.
- Docker, the pipelines, real email, push, virus scanner and Azure have never been run here. See DEVELOPMENT_PROGRESS.md.

## What can be reused

`shared/` holds everything both web apps have in common: shell, search, forms, dialogs, tables, file handling, charts, task and project lists.
In the backend: scoped access, the audit log, live events, notifications, files, and background jobs that run once across servers.
New modules should start from these.

## Changes needed next

| Part | Changes |
|---|---|
| Database | Tables for each missing module, listed at the end of docs/DATABASE.md. Additions only |
| Backend | A module for each; an approval engine that leave, expenses and documents can share; a text index for search |
| Workspace | Day and week calendar, then the new modules |
| Administration | Approvals, exports, a page for Operations, settings for integrations |

## Tests

See DEVELOPMENT_PROGRESS.md. Every route is covered by a test that fails if it is unprotected. The main paths run in a real
browser, with accessibility checks in both themes. There is no load test, and no review with a screen reader.

## Going back

The redesign is on its own branch, so `main` still holds the earlier version.

1. Return to the earlier code: `git switch main`.
2. The database may stay as it is. The update `20270108090000_home` only adds two tables, `ProjectFavourite` and `HomeLayout`,
   which the earlier version never reads.
3. To remove them as well, which deletes favourites and Home arrangements and nothing else:

The update `20270109090000_saved_views_and_updates` adds two more, `SavedView` and `ProjectUpdate`. Undo the newest first; this deletes
saved views and written project updates:

```sql
DROP TABLE "ProjectUpdate";
DROP TABLE "SavedView";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270109090000_saved_views_and_updates';
```

```sql
DROP TABLE "HomeLayout";
DROP TABLE "ProjectFavourite";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270108090000_home';
```
