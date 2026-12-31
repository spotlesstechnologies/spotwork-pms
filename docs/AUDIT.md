# Audit of SpotWork against the Unified Enterprise brief

27 December 2026, on the branch `redesign`. Section numbers are those of the brief. "Partly" means that what exists works; the
missing parts are named and are not shown in the interface.

## Inventory

| § | Area | State | Works | Missing |
|---|---|---|---|---|
| 5–7 | Design system, shell, navigation | Done, after the owner's prototype | Navy sidebar in sections, white top bar, light and dark, phone layouts | Menu entries for modules that do not exist yet |
| 8 | Home dashboard | Done but for the AI panel | Banner, five figures, projects, status ring, schedule, calendar, tasks, activity, what is coming up, quick actions, own arrangement | AI panel (Phase 6), resizing panels |
| 9 | Create menu | Partly | Task, project, meeting, message, channel, daily report, request, leave, form | Documents |
| 10–11 | Organisations, roles and access | Done | Companies to any depth, departments, teams, 15 roles, custom roles, scoped and expiring grants | Time-limited access requests |
| 12 | CEO overview | Partly | Delivery, status, trends, people, gaps, activity, drill-down | Revenue and expenses (no source connected) |
| 13 | Head of Operations | Partly | Same delivery screens, limited to their companies | A dashboard of its own |
| 14 | My work | Partly | Assigned, created, watched, by day and by state | Focus time |
| 15 | Activity centre | Partly | Activity in projects, notifications with choices | Snooze, save and archive notifications, filters by kind |
| 16 | Projects | Partly | Members, milestones, risks, budgets, templates, health, favourites, timeline, roadmap, overview with written updates, files, discussion, workload, saved views | Portfolios, objectives, dependencies between projects |
| 17–18 | Tasks and workflow | Partly | Subtasks, dependencies, checklists, labels, watchers, repeats, files, history, workflow editor, side panel, copies, many changed at once | Rich text, custom fields, approval gates, escalation |
| 19 | Agile centre | Partly | Backlog, sprints, points, burndown, velocity, epics, releases | Test cases, burnup, cycle and lead time, GitHub and GitLab |
| 20–21 | Channels and chat | Partly | Public, private, project and announcement channels, threads, reactions, mentions, pins, search, voice notes, read receipts | Channel tabs, files and tasks of a channel, scheduled messages, polls |
| 22 | Calls and meetings | Partly | Voice and video calls of up to eight people with screen sharing, a page of meetings, invitations, Join for a link to a call elsewhere | Calls of more than eight. Needs a media server |
| 23 | Calendar | Partly | Month, events, invitations, availability, repeats, reminders | Day and week views, rooms, exchange with Google and Outlook |
| 24 | Documents | Partly | A list of every file one may open, with search. A library with folders, versions and a bin: private, company, department and project files | Previews, comments, approvals, templates, writing together, Google Drive and OneDrive |
| 25 | Knowledge base | Done | Spaces, pages in a tree, seven kinds, templates, drafts, review, versions, comments, files, search | Two people writing in one page at the same moment |
| 26 | Whiteboards | Done | Notes, shapes, lines, drawing by hand, frames, seven templates, drawing together with pointers, comments, sharing | Pictures on a board |
| 27 | My notes | Done | Notebooks, pins, sharing, reminders, links to projects and events, bookmarks, quick capture | Pictures in notes |
| 28 | Forms | Done | Forms, surveys, polls, incidents, conditions, anonymous answers, results, answers that start a request, CSV | Files as answers |
| 29 | Directory | Partly | Search, profiles, reporting line, chart of the organisation | Skills, pictures of people |
| 30 | Self-service | Partly | Own profile, devices, notification choices, leave, attendance, timesheets, requests, equipment | Payslips |
| 31 | Daily reports | Done | Automatic task list, review, missing and late reports, summary | |
| 32 | Approvals | Done | Kinds of request, stages, stand-ins, escalation, changes asked for, history, files | Stages side by side |
| 33 | Goals and performance | Done | Objectives with key results, KPIs, thanks and private feedback, reviews in the words of the manager and the person, development plans | Reminders to check in |
| 34 | Analytics | Partly | Trends, delivery, burndown, report builder with 16 defined figures, saved and shared reports, forecast, PDF, Excel and CSV | Reports sent by email on a schedule |
| 35 | Automation | Done | Builder, ten templates, conditions, seven kinds of step, history, failures, trying again, on and off, all projects in the admin portal | Summaries across the company |
| 37 | Integrations | Partly, never run against the real services | GitHub, GitLab, webhooks, keys for the REST API, calendars that follow SpotWork | Entra ID, Google Drive, OneDrive, Figma, Vercel, Azure; calendars in both directions |
| 36 | SpotWork AI | Done, never run against the real service | Questions about projects, tasks, pages, chat, notes and calendar; summaries; suggested tasks, risks, comments and notes; daily limit; usage | Reading attached files |
| 38 | Search | Partly | Projects, tasks, people, files, pages and actions together; messages in Chat | Words inside files, filters |
| 39 | Notifications | Done | In the app, email, browser, by topic | |
| 40–41 | Personalisation, shortcuts | Partly | Theme, Home arrangement, favourites, recent, shortcuts that can be switched off | Text size, language, choosing own shortcuts |
| 44–45 | Administration and security | Partly | Audit log, sessions, health, scoped access | Multi-factor sign-in (removed at the owner's request), single sign-on, rules for the records of people who left |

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
| Backend | A module for each; a text index for search |
| Workspace | Day and week calendar, then the new modules |
| Administration | Exports, a page for Operations, settings for integrations |

## Tests

See DEVELOPMENT_PROGRESS.md. Every route is covered by a test that fails if it is unprotected. The main paths run in a real
browser, with accessibility checks in both themes. There is no load test, and no review with a screen reader.

## Going back

The redesign is on its own branch, so `main` still holds the earlier version.

1. Return to the earlier code: `git switch main`.
2. The database may stay as it is. The update `20270108090000_home` only adds two tables, `ProjectFavourite` and `HomeLayout`,
   which the earlier version never reads.
3. To remove them as well, which deletes favourites and Home arrangements and nothing else:

The newest update comes first. **This deletes the document library with every version in it.** Files on tasks, in chats and elsewhere stay. The contents of the library's files are deleted from storage within the hour.

```sql
BEGIN;
UPDATE "StoredFile" SET "uploadedById" = NULL WHERE "documentId" IS NOT NULL;
ALTER TABLE "StoredFile" DROP CONSTRAINT "StoredFile_one_place";
DROP INDEX "StoredFile_unused";
DROP TABLE "DocumentVersion";
ALTER TABLE "StoredFile" DROP COLUMN "documentId";
DROP TABLE "Document";
DROP TABLE "Folder";
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_one_place" CHECK (num_nonnulls("taskId", "reportId", "messageId", "requestId", "pageId") <= 1);
CREATE INDEX "StoredFile_unused" ON "StoredFile" ("createdAt") WHERE num_nonnulls("taskId", "reportId", "messageId", "requestId", "pageId") = 0;
DELETE FROM "RolePermission" WHERE "permissionKey" = 'document.manage';
DELETE FROM "Permission" WHERE "key" = 'document.manage';
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270130090000_document_library';
COMMIT;
```

Messages with HR are undone next. **This opens older messages with HR again to whoever used a password link that someone else made.** Links not used yet stop working.

```sql
BEGIN;
UPDATE "UserToken" SET "usedAt" = now() WHERE "handed" AND "usedAt" IS NULL;
ALTER TABLE "UserToken" DROP COLUMN "handed";
ALTER TABLE "User" DROP COLUMN "earlierPasswordHash", DROP COLUMN "hrHiddenSince";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270129090000_messages_with_hr_hidden';
COMMIT;
```

Swaps of shifts are undone next. **This deletes the record of swapped shifts.** The shifts stay with whoever has them now.

```sql
BEGIN;
DROP TABLE "ShiftSwap";
DROP TYPE "ShiftSwapState";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270128090000_shift_swaps';
COMMIT;
```

HR cases are undone next. **This deletes all HR cases, with everything written in them. Their files are deleted within the hour.** Check first which of them must be kept.

```sql
BEGIN;
UPDATE "StoredFile" SET "uploadedById" = NULL WHERE "hrEntryId" IS NOT NULL;
ALTER TABLE "StoredFile" DROP COLUMN "hrEntryId";
DROP TABLE "HrCaseEntry", "HrCaseHandler", "HrCase";
DROP TYPE "HrCaseKind";
DELETE FROM "Notification" WHERE "link" LIKE '/hr-cases%';
DELETE FROM "RolePermission" WHERE "permissionKey" = 'hr_case.manage';
DELETE FROM "Permission" WHERE "key" = 'hr_case.manage';
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270127090000_hr_cases';
COMMIT;
```

Shifts are undone next. **This deletes all planned shifts and offers for them.**

```sql
BEGIN;
DROP TABLE "ShiftOffer", "Shift";
DELETE FROM "Notification" WHERE "link" LIKE '/shifts%';
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270126090000_shifts';
COMMIT;
```

Equipment is undone next. **This deletes the list of equipment, and who has what.** Export or write it down first.

```sql
BEGIN;
DROP TABLE "EquipmentLoan", "Equipment";
DROP TYPE "EquipmentKind";
DELETE FROM "Notification" WHERE "link" = '/equipment';
DELETE FROM "RolePermission" WHERE "permissionKey" = 'equipment.manage';
DELETE FROM "Permission" WHERE "key" = 'equipment.manage';
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270125090000_equipment';
COMMIT;
```

Checklists are undone next. **This deletes all checklists for joining and leaving, and the standard steps of each company.** What was handed over stays handed over.

```sql
BEGIN;
DROP TABLE "StaffStep", "StaffChecklist", "StaffTemplateStep";
DROP TYPE "StaffStepWho", "StaffChecklistKind";
DELETE FROM "Notification" WHERE "link" LIKE '/checklists%';
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270124090000_staff_checklists';
COMMIT;
```

Automations are undone next. **This deletes all automations and their history.** What they did stays, but no longer says that an automation did it.

```sql
BEGIN;
ALTER TABLE "TaskActivity" DROP COLUMN "automation";
ALTER TABLE "TaskComment" DROP COLUMN "automation";
DROP TABLE "AutomationRun", "Automation";
DROP TYPE "AutomationState";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270123090000_automations';
COMMIT;
```

Group calls are undone next. That takes calls back to two people at a time, and forgets those of the last day.

```sql
BEGIN;
DELETE FROM "Call";
DROP TABLE "CallPerson";
DROP TYPE "CallPlace";
DROP INDEX "CallSignal_callId_idx", "CallSignal_toSeat_id_idx", "CallSignal_fromSeat_idx";
ALTER TABLE "CallSignal" DROP COLUMN "fromSeat", DROP COLUMN "toSeat", ADD COLUMN "fromId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "CallSignal_callId_id_idx" ON "CallSignal"("callId", "id");
CREATE INDEX "CallSignal_fromId_idx" ON "CallSignal"("fromId");
ALTER TABLE "Call" DROP COLUMN "group", ADD COLUMN "calleeId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD COLUMN "callerSeat" UUID NOT NULL, ADD COLUMN "calleeSeat" UUID,
  ADD COLUMN "callerSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, ADD COLUMN "calleeSeenAt" TIMESTAMPTZ(3);
CREATE INDEX "Call_calleeId_idx" ON "Call"("calleeId");
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270122090000_group_calls';
COMMIT;
```

Integrations are undone next. **This deletes all webhooks, connected repositories, keys for programs and calendar addresses.** Tasks and history stay.

```sql
BEGIN;
DROP TRIGGER "TaskActivity_work_event" ON "TaskActivity";
DROP TRIGGER "ProjectUpdate_work_event" ON "ProjectUpdate";
DROP TRIGGER "RequestEvent_work_event" ON "RequestEvent";
DROP FUNCTION work_event_from_task(), work_event_from_update(), work_event_from_request(), work_event_depth();
DROP TABLE "CodeLink", "CodeConnection", "CalendarFeed", "ApiKey", "WebhookDelivery", "Webhook", "WorkEvent";
DROP TYPE "DeliveryState", "CodeHost", "CodeKind";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270121090000_integrations';
COMMIT;
```

Calls are undone next. That deletes notifications of missed calls.

```sql
BEGIN;
DROP TABLE "CallSignal", "Call";
DROP TYPE "CallState", "CallOutcome";
DELETE FROM "Notification" WHERE "topic" = 'CALLS';
DELETE FROM "NotificationChoice" WHERE "topic" = 'CALLS';
ALTER TYPE "NotificationTopic" RENAME TO "NotificationTopic_old";
CREATE TYPE "NotificationTopic" AS ENUM ('TASKS', 'MENTIONS', 'MESSAGES', 'DEADLINES', 'REPORTS', 'ANNOUNCEMENTS', 'SECURITY', 'EVENTS', 'APPROVALS', 'FORMS', 'GOALS', 'KNOWLEDGE');
ALTER TABLE "Notification" ALTER COLUMN "topic" TYPE "NotificationTopic" USING "topic"::text::"NotificationTopic";
ALTER TABLE "NotificationChoice" ALTER COLUMN "topic" TYPE "NotificationTopic" USING "topic"::text::"NotificationTopic";
DROP TYPE "NotificationTopic_old";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270120090000_calls';
COMMIT;
```

SpotWork AI is undone next. **This deletes all conversations with SpotWork AI, and its settings.** What it helped to make stays.

```sql
BEGIN;
DROP TABLE "AiProposal", "AiMessage", "AiConversation", "AiUsage", "AiSettings";
DROP TYPE "AiRole", "AiProposalKind", "AiProposalState";
DELETE FROM "RolePermission" WHERE "permissionKey" = 'integration.manage';
DELETE FROM "Permission" WHERE "key" = 'integration.manage';
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270115090000_assistant';
COMMIT;
```

The knowledge base, notes and whiteboards are undone next. **This deletes the whole knowledge base, all notes, bookmarks and whiteboards.** Make a copy of the database first.

```sql
BEGIN;
DROP TABLE "WhiteboardComment", "WhiteboardItem", "WhiteboardShare", "Whiteboard", "Bookmark", "NoteShare", "Note", "Notebook";
DELETE FROM "StoredFile" WHERE "pageId" IS NOT NULL;
ALTER TABLE "StoredFile" DROP CONSTRAINT "StoredFile_one_place";
DROP INDEX "StoredFile_unused";
ALTER TABLE "StoredFile" DROP COLUMN "pageId", DROP COLUMN "onlyDraft";
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_one_place" CHECK (num_nonnulls("taskId", "reportId", "messageId", "requestId") <= 1);
CREATE INDEX "StoredFile_unused" ON "StoredFile" ("createdAt") WHERE num_nonnulls("taskId", "reportId", "messageId", "requestId") = 0;
DROP TABLE "WikiComment", "WikiVersion", "WikiPage", "WikiWriter", "WikiSpace";
DROP TYPE "WikiKind", "WikiState", "NoteKind";
DELETE FROM "Notification" WHERE "topic" = 'KNOWLEDGE';
DELETE FROM "NotificationChoice" WHERE "topic" = 'KNOWLEDGE';
ALTER TYPE "NotificationTopic" RENAME TO "NotificationTopic_old";
CREATE TYPE "NotificationTopic" AS ENUM ('TASKS', 'MENTIONS', 'MESSAGES', 'DEADLINES', 'REPORTS', 'ANNOUNCEMENTS', 'SECURITY', 'EVENTS', 'APPROVALS', 'FORMS', 'GOALS');
ALTER TABLE "Notification" ALTER COLUMN "topic" TYPE "NotificationTopic" USING "topic"::text::"NotificationTopic";
ALTER TABLE "NotificationChoice" ALTER COLUMN "topic" TYPE "NotificationTopic" USING "topic"::text::"NotificationTopic";
DROP TYPE "NotificationTopic_old";
DELETE FROM "RolePermission" WHERE "permissionKey" = 'knowledge.manage';
DELETE FROM "Permission" WHERE "key" = 'knowledge.manage';
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270114090000_knowledge';
COMMIT;
```

Files that were added to pages stay in storage and have to be deleted there.

Goals and reports are undone next. **This deletes all goals, KPIs, reviews, feedback, development plans and saved reports.** Make a copy of the database first.

```sql
BEGIN;
DROP TABLE "SavedReport", "DevelopmentItem", "PerformanceReview", "Feedback", "KpiValue", "Kpi", "CheckIn", "KeyResult", "Objective";
DROP TYPE "ReviewSummary", "ReviewState", "KpiCadence", "GoalOutcome", "GoalLevel";
DELETE FROM "Notification" WHERE "topic" = 'GOALS';
DELETE FROM "NotificationChoice" WHERE "topic" = 'GOALS';
ALTER TYPE "NotificationTopic" RENAME TO "NotificationTopic_old";
CREATE TYPE "NotificationTopic" AS ENUM ('TASKS', 'MENTIONS', 'MESSAGES', 'DEADLINES', 'REPORTS', 'ANNOUNCEMENTS', 'SECURITY', 'EVENTS', 'APPROVALS', 'FORMS');
ALTER TABLE "Notification" ALTER COLUMN "topic" TYPE "NotificationTopic" USING "topic"::text::"NotificationTopic";
ALTER TABLE "NotificationChoice" ALTER COLUMN "topic" TYPE "NotificationTopic" USING "topic"::text::"NotificationTopic";
DROP TYPE "NotificationTopic_old";
DELETE FROM "RolePermission" WHERE "permissionKey" IN ('analytics.view', 'objective.manage', 'performance.manage');
DELETE FROM "Permission" WHERE "key" IN ('analytics.view', 'objective.manage', 'performance.manage');
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270113090000_performance';
COMMIT;
```

The three updates for requests, workforce and forms are undone next, in this order. **This deletes every request, all leave and
hours, and every form with its answers.** Make a copy of the database first.

```sql
BEGIN;
DROP TABLE "FormResponse", "FormReceipt", "FormReader", "Form";
DROP TYPE "FormKind", "FormState";
DROP TABLE "Timesheet", "TimeEntry", "AttendanceCorrection", "ClockEntry", "LeaveAdjustment", "Leave", "LeaveType", "Holiday";
ALTER TABLE "EmployeeProfile" DROP COLUMN "scheduleId";
DROP TABLE "WorkSchedule";
DELETE FROM "StoredFile" WHERE "requestId" IS NOT NULL;
ALTER TABLE "StoredFile" DROP CONSTRAINT "StoredFile_one_place";
ALTER TABLE "StoredFile" DROP COLUMN "requestId";
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_one_place" CHECK (num_nonnulls("taskId", "reportId", "messageId") <= 1);
CREATE INDEX "StoredFile_unused" ON "StoredFile" ("createdAt") WHERE num_nonnulls("taskId", "reportId", "messageId") = 0;
DROP TABLE "Delegation", "RequestEvent", "RequestStep", "WorkRequest", "RequestStage", "RequestType";
DROP TYPE "RequestAction", "StepState", "ApproverRule", "RequestStatus", "RequestPurpose";
DELETE FROM "Notification" WHERE "topic" IN ('APPROVALS', 'FORMS');
DELETE FROM "NotificationChoice" WHERE "topic" IN ('APPROVALS', 'FORMS');
ALTER TYPE "NotificationTopic" RENAME TO "NotificationTopic_old";
CREATE TYPE "NotificationTopic" AS ENUM ('TASKS', 'MENTIONS', 'MESSAGES', 'DEADLINES', 'REPORTS', 'ANNOUNCEMENTS', 'SECURITY', 'EVENTS');
ALTER TABLE "Notification" ALTER COLUMN "topic" TYPE "NotificationTopic" USING "topic"::text::"NotificationTopic";
ALTER TABLE "NotificationChoice" ALTER COLUMN "topic" TYPE "NotificationTopic" USING "topic"::text::"NotificationTopic";
DROP TYPE "NotificationTopic_old";
DELETE FROM "RolePermission" WHERE "permissionKey" IN ('request.manage', 'workforce.manage', 'form.manage');
DELETE FROM "Permission" WHERE "key" IN ('request.manage', 'workforce.manage', 'form.manage');
DELETE FROM "_prisma_migrations" WHERE migration_name IN ('20270112090000_forms', '20270111090000_workforce', '20270110090000_requests');
COMMIT;
```

Files that were attached to requests stay in storage and have to be deleted there. These steps were run on a copy, and the updates applied again after them.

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
