# Architecture

## Shape

```mermaid
flowchart LR
  staff([Staff]) --> fe[spotwork-frontend<br/>Next.js]
  leaders([Executives and administrators]) --> ad[spotwork-admin<br/>Next.js]
  fe -- HTTPS, JSON, WebSocket --> api
  ad -- HTTPS, JSON --> api
  subgraph api[spotwork-backend, NestJS modular monolith]
    identity[Identity] ~~~ organisation[Organisation] ~~~ people[People and roles]
    projects[Projects and tasks] ~~~ reports[Daily reports] ~~~ chat[Chat and calls] ~~~ notifications[Notifications] ~~~ stored[Files] ~~~ events[Calendar events] ~~~ requests[Requests] ~~~ workforce[Leave and hours] ~~~ forms[Forms] ~~~ performance[Goals and reviews] ~~~ analytics[Analytics] ~~~ knowledge[Knowledge, notes and whiteboards]
    security[Security and audit] ~~~ insights[Executive insights] ~~~ system[System]
  end
  api --> db[(PostgreSQL)]
  api --> smtp[SMTP]
  api --> files[Files: a folder or Azure Blob Storage]
  api --> clamav[ClamAV]
  api --> push[Push services of the browsers]
```

The browser calls the API directly. The two web applications hold no business
logic, secrets or database access; they decide what to show, and the API decides
what is allowed.

SpotWork AI calls the API of Anthropic, when it is set up (ADR 0025). Webhooks send to addresses that administrators choose (ADR 0026). Added later: LiveKit for calls of more than eight.

Calls go straight from browser to browser. The API only introduces them (ADR 0030).
Chat and calls are the same code in both applications, in `shared/chat`.

Browsers of both applications keep one Socket.IO connection open. It says only *that* something changed;
the browser then asks the API. PostgreSQL carries these events between API instances (ADR 0012).

## Backend modules

| Module | Folder | Owns |
|---|---|---|
| Identity | `src/identity` | Sign-in, sessions, passwords, emailed links |
| Organisation | `src/organisation` | Organisations, departments, teams |
| People | `src/people` | Employee records, positions, roles, role grants |
| Projects | `src/projects` | Projects, members, workflows, milestones, labels, epics, releases, sprints, tasks, repeating tasks, templates, checklists, mentions, risks, budgets, board, calendar, timeline, trends, delivery figures |
| Reports | `src/reports` | Daily reports, their review, the daily summary |
| Chat | `src/chat` | Channels, direct and group messages, threads, reactions, saved messages, search |
| Calls | `src/calls` | Ringing, joining and leaving calls of two to eight people, and the browsers' introductions (ADR 0030) |
| Notifications | `src/notifications` | The list, choices, emails, browser notifications, reminders (ADR 0013) |
| Files | `src/files` | Uploads, scanning, storage, who may open what (ADR 0014) |
| Events | `src/events` | Calendar events, invitations, availability, their reminders (ADR 0015) |
| Requests | `src/requests` | Kinds of request, stages, decisions, stand-ins (ADR 0017) |
| Workforce | `src/workforce` | Leave, holidays, hours of work, attendance, timesheets, the export for payroll (ADR 0018) |
| Joining and leaving | `src/staff-checklists` | Checklists for people who start or leave, standard steps, handing over (ADR 0029) |
| Equipment | `src/equipment` | What belongs to each company, who has it and had it (ADR 0031) |
| HR cases | `src/hr-cases` | Confidential records about a person, and writing to HR (ADR 0034) |
| Library | `src/library` | Folders and documents with versions, for a person, company, department or project (ADR 0036) |
| Shifts | `src/shifts` | Planning by the week, publishing, open shifts and offers (ADR 0033), swaps between colleagues (ADR 0035) |
| Forms | `src/forms` | Forms, surveys, polls, answers, results (ADR 0019) |
| Performance | `src/performance` | Objectives, key results, KPIs, feedback, reviews, development plans (ADR 0020) |
| Analytics | `src/analytics` | Definitions of the figures, report builder, saved reports, forecast, PDF, Excel and CSV (ADR 0021) |
| Knowledge | `src/knowledge` | Spaces, pages, review, versions, comments (ADR 0022) |
| Notes | `src/notes` | Personal notes, notebooks, bookmarks, their reminders (ADR 0023) |
| Whiteboards | `src/whiteboards` | Boards, what is on them, drawing together, comments (ADR 0024) |
| SpotWork AI | `src/ai` | Conversations, look-ups, suggestions, limits (ADR 0025) |
| Automations | `src/automations` | Rules of a project, their runs and history (ADR 0027) |
| Integrations | `src/integrations` | Webhooks, repositories, keys for programs, calendar addresses (ADR 0026) |
| Security | `src/security` | Sign-in attempts, live sessions, audit log |
| Insights | `src/insights` | Executive overview |
| System | `src/system` | Health checks, status, figures for monitoring, removing old records of signing in (ADR 0028) |
| Core | `src/access`, `audit`, `live`, `mail`, `prisma`, `config` | Shared infrastructure |

A module uses another only through a service that its Nest module exports. That is
the seam along which one could later become its own service.

## A request

1. Rate limit, by address for sign-in routes and by token otherwise.
2. `AuthGuard` verifies the token **and** loads the live session, so sign-out,
   suspension and role changes apply to the very next request.
3. `@RequirePermission` checks the permission is held somewhere.
4. The DTO is validated; unknown fields are rejected.
5. The service checks the permission against the specific resource's scope.
6. The change and its audit record are written in one transaction.

## Access model

A **grant** is a role held at a scope: an organisation (optionally with every
organisation beneath it), a department, or a team. `AccessContext`
(`src/access/access-context.ts`) is the only place this is evaluated: `can()` for
one resource, `...Where()` filters for lists.

- Something you may not see answers 404; something you see but may not change, 403.
- **No escalation**: you can grant or remove a role only if you hold all of its
  permissions over at least that scope. Nobody changes their own roles or status,
  or manages someone holding permissions they lack.

## Environments

| | Database | Web | Mail |
|---|---|---|---|
| Local | Embedded PostgreSQL, or Docker | `next dev` | Files in `.local/mail`, or Mailpit |
| Test | Throwaway, cloned per test file | Built output | Files |
| Production | PostgreSQL 18 | Containers | SMTP |

`deploy/` is for one Linux server; see [OPERATIONS.md](OPERATIONS.md) and ADR 0028.

A later target on Azure: Container Apps for the three images and the migration job,
Database for PostgreSQL, Key Vault, Front Door, Log Analytics. The templates
do not exist yet. The API and both web applications must share a
registrable domain (for example `app.`, `admin.` and `api.spotwork.example`), because
the refresh cookie is `SameSite=Strict`.
