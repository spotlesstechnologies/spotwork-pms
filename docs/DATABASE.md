# Database

`spotwork-backend/prisma/schema.prisma` and its migrations are authoritative. This
page explains what exists and the planned model for later phases.

## Phase 1, implemented

```mermaid
erDiagram
  Organisation ||--o{ Organisation : "parent of"
  Organisation ||--o{ Department : has
  Department ||--o{ Team : has
  User ||--|| EmployeeProfile : has
  User ||--o{ Membership : "works in"
  Organisation ||--o{ Membership : ""
  Department |o--o{ Membership : ""
  Team |o--o{ Membership : ""
  User ||--o{ RoleAssignment : holds
  Role ||--o{ RoleAssignment : "granted as"
  Organisation ||--o{ RoleAssignment : "scoped to"
  Role ||--o{ RolePermission : ""
  Permission ||--o{ RolePermission : ""
  Organisation |o--o{ Role : "owns custom"
  User ||--o{ Session : ""
  User ||--o{ UserToken : ""
  Organisation |o--o{ AuditLog : ""
```

`LoginAttempt` stands alone, since an attempt may name an account that does not exist.

Rules enforced by the database, not only by code:

- A department, team, membership or role grant cannot mix organisations (composite foreign keys).
- One primary position per person; no duplicate positions or grants (partial and `NULLS NOT DISTINCT` indexes, PostgreSQL 15+).
- Emails are lowercase; only a parent company has no parent.
- `AuditLog` rejects UPDATE, DELETE and TRUNCATE (triggers).

Ids are UUIDv7 where Prisma creates them, so primary keys stay roughly in insertion
order and logs can page by id. Organisations use `path` (`/root/child/`) for subtree checks.

## Projects and tasks, implemented

```mermaid
erDiagram
  Organisation ||--o{ Project : owns
  Department |o--o{ Project : ""
  Project ||--|{ ProjectMember : has
  Project ||--|{ WorkflowStatus : "board columns"
  WorkflowStatus ||--o{ WorkflowTransition : "may go to"
  Project ||--o{ Task : has
  WorkflowStatus ||--o{ Task : ""
  Task ||--o{ Task : "subtask of"
  Task ||--o{ TaskDependency : "waits for"
  Task ||--o{ TaskAssignee : ""
  ProjectMember ||--o{ TaskAssignee : ""
  Task ||--o{ TaskComment : ""
  Task ||--o{ TaskActivity : ""
  Task ||--o{ ChecklistItem : ""
  TaskComment ||--o{ CommentMention : names
  User ||--o{ CommentMention : ""
```

- Composite foreign keys keep a task's status, parent, dependencies and assignees in its own project.
  Only a project's managers assign. Only members can be assigned; removing a member removes their assignments.
- Circular dependencies are refused by the API under the project's lock (ADR 0007), not by a constraint.
- A task is overdue when its due date is before today in Lagos, and it is still open.

- `ProjectUpdate` is what managers write about how a project stands, each with the health it had then. `SavedView` belongs to one person and goes with them or the project.
- `ProjectFavourite` holds each person's starred projects. `HomeLayout` holds the order and the hidden panels of their Home.

## Planning and daily reports, implemented

```mermaid
erDiagram
  Project ||--o{ Milestone : has
  Milestone |o--o{ Task : groups
  Project ||--o{ Label : has
  Label ||--o{ TaskLabel : ""
  Task ||--o{ TaskLabel : ""
  Project ||--o{ Sprint : has
  Sprint |o--o{ Task : plans
  Sprint ||--o{ SprintDay : "stood at"
  Project ||--o{ Epic : has
  Epic |o--o{ Task : groups
  Project ||--o{ Release : has
  Release |o--o{ Task : ships
  Project ||--o{ RecurringTask : has
  RecurringTask |o--o{ Task : creates
  RecurringTask ||--o{ RecurringAssignee : ""
  Task ||--o{ TaskWatcher : ""
  Organisation ||--o{ ProjectTemplate : has
  Project ||--o{ Risk : has
  Project ||--o| ProjectBudget : has
  ProjectBudget ||--o{ ProjectCost : "spent as"
  User ||--o{ DailyReport : writes
  User |o--o{ DailyReport : reviews
  DailyReport ||--o{ DailyReportTask : lists
  Task |o--o{ DailyReportTask : ""
  DailyReport ||--o{ DailyReportComment : ""
```

- Composite foreign keys keep a task's milestone, epic, release, sprint and labels in its own project.
- One running sprint per project (partial unique index). Checks keep subtasks out of sprints, epics and releases, and without points (ADR 0009).
- Amounts are above zero, a risk has a closing time exactly when it is not open, and nobody has ticked an unticked item (checks).
- One report per person per day. Checks refuse a review by the author, or a decision without a time.
- `ProjectTemplate.content` is one JSON document, described in `src/projects/template-content.ts` (ADR 0011).
- `DailyReportTask` copies the task's title and group, so a report keeps saying what it said.

## Chat, implemented

```mermaid
erDiagram
  Organisation |o--o{ Channel : "belongs to"
  Department |o--o{ Channel : ""
  Project |o--o| Channel : ""
  Channel ||--o{ ChannelMember : has
  User ||--o{ ChannelMember : ""
  Channel ||--o{ Message : has
  Message |o--o{ Message : "thread reply"
  Message ||--o{ Reaction : ""
  Message ||--o{ MessageMention : names
  Message ||--o{ SavedMessage : ""
  User ||--o| ChatSetting : ""
  User ||--o{ LiveConnection : "online now"
```

- Messages are numbered within their channel, and a sender's `clientId` is unique there, so none is stored twice.
- One direct or group conversation for each set of people (`directKey`), one channel a project, and one public channel of each name in a company.
- A trigger on `Session` announces that one has ended, so its live connections close at once.
- `LiveConnection` exists only while a browser is connected. It is not a history of who was online.

`Call` holds a call in a conversation, `CallPerson` whoever was called and what became of it, and `CallSignal` the browsers'
introductions. Signals go when either side leaves, calls a day after they end (ADR 0030).

## Notifications, implemented

```mermaid
erDiagram
  User ||--o{ Notification : "is told"
  User ||--o{ NotificationChoice : ""
  User ||--o{ PushDevice : ""
  Session ||--o{ PushDevice : "ends with"
```

- `Notification` is also the queue for emails and browser notifications (ADR 0013). Rows are deleted after 90 days.
- `key` is unique for each person, so a reminder is given once. A link must be a path in the workspace (check).
- The API sets each connection to UTC. The Prisma adapter sends times without a zone, so on a server set to Lagos time they were stored an hour off until this was added.

## Files, implemented

```mermaid
erDiagram
  User ||--o{ StoredFile : uploaded
  Task ||--o{ StoredFile : ""
  DailyReport ||--o{ StoredFile : ""
  Message ||--o{ StoredFile : ""
  WorkRequest ||--o{ StoredFile : ""
  Document ||--o{ StoredFile : ""
  Folder |o--o{ Folder : in
  Folder |o--o{ Document : ""
  Document ||--o{ DocumentVersion : ""
  DocumentVersion }o--|| StoredFile : ""
```

A file is in one place at most, whichever that is. Its contents are in storage, never in the database, so back up both.

- `Folder` and `Document` have exactly one of `organisationId`, `departmentId`, `projectId` and `ownerId`. That decides who may open them (ADR 0036).
- `Document.fileId` is the file of the current version. Two versions share a file when an earlier one was used again.

## Calendar events, implemented

```mermaid
erDiagram
  User |o--o{ CalendarEvent : organises
  Organisation |o--o{ CalendarEvent : "calendar of"
  Department |o--o{ CalendarEvent : "calendar of"
  CalendarEvent ||--o{ EventInvitation : ""
  User ||--o{ EventInvitation : "answers"
  CalendarEvent ||--o{ EventSkip : "not on"
```

One row holds a whole series; its days are worked out when read (ADR 0015). An event ends after it starts, and one of a
department names its organisation (checks).

## Requests, workforce and forms, implemented

```mermaid
erDiagram
  Organisation ||--o{ RequestType : ""
  RequestType ||--o{ RequestStage : "decided in"
  RequestType |o--o{ WorkRequest : ""
  User ||--o{ WorkRequest : asks
  WorkRequest ||--|{ RequestStep : "given to"
  WorkRequest ||--|{ RequestEvent : history
  User ||--o{ Delegation : "stood in for"
  WorkRequest ||--o| Leave : ""
  LeaveType ||--o{ Leave : ""
  LeaveType ||--o{ LeaveAdjustment : ""
  User ||--o{ ClockEntry : ""
  WorkRequest ||--o| AttendanceCorrection : ""
  User ||--o{ TimeEntry : ""
  Task |o--o{ TimeEntry : ""
  WorkRequest ||--o| Timesheet : ""
  WorkSchedule |o--o{ EmployeeProfile : ""
  Form ||--o{ FormResponse : ""
  Form ||--o{ FormReceipt : "answered by"
  Form ||--o{ FormReader : ""
```

- Whether leave, a correction or a timesheet is agreed is known from its request alone, so the two never disagree.
- Checks: a request is never given to its sender, one that waits always has an approver, leave stays in one year, a timesheet starts on a Monday, and a form that starts requests is not anonymous.
- `FormReceipt` has no time and no link to the answer, so that an anonymous answer cannot be traced.

## Goals, reviews and reports, implemented

```mermaid
erDiagram
  Organisation ||--o{ Objective : ""
  Department |o--o{ Objective : ""
  Team |o--o{ Objective : ""
  User |o--o{ Objective : "personal"
  Objective |o--o{ Objective : "contributes to"
  Objective ||--o{ KeyResult : ""
  Project |o--o{ KeyResult : "followed by"
  KeyResult ||--o{ CheckIn : ""
  Kpi ||--o{ KpiValue : "week or month"
  User ||--o{ PerformanceReview : about
  User ||--o{ PerformanceReview : writes
  User ||--o{ DevelopmentItem : ""
  User ||--o{ Feedback : receives
  User ||--o{ SavedReport : ""
```

- Checks: the place of a goal matches its level, a key result has somewhere to go, nobody reviews themselves or sends feedback to themselves, and a person has one open review at a time.
- `SavedReport` holds settings, never figures.

## Knowledge, notes and whiteboards, implemented

```mermaid
erDiagram
  Organisation ||--o{ WikiSpace : ""
  Department |o--o{ WikiSpace : ""
  Project |o--o{ WikiSpace : ""
  WikiSpace ||--o{ WikiWriter : ""
  WikiSpace ||--o{ WikiPage : ""
  WikiPage |o--o{ WikiPage : "beneath"
  WikiPage ||--o{ WikiVersion : "published as"
  WikiPage ||--o{ WikiComment : ""
  WikiPage |o--o{ StoredFile : ""
  User ||--o{ Note : owns
  Notebook |o--o{ Note : ""
  Note ||--o{ NoteShare : ""
  User ||--o{ Bookmark : ""
  User |o--o{ Whiteboard : owns
  Whiteboard ||--o{ WhiteboardShare : ""
  Whiteboard ||--o{ WhiteboardItem : ""
  Whiteboard ||--o{ WhiteboardComment : ""
```

- Checks: a space or board has one kind of place, a page is not beneath itself, a published page has its words, and a bookmark is an address that can be opened safely.
- `StoredFile.onlyDraft` hides a file from readers until its page is published.

## SpotWork AI, implemented

`AiConversation` belongs to one person and holds `AiMessage` rows, exactly as sent and received, and `AiProposal` rows, which wait for a yes. `AiUsage` counts questions and
tokens by person and day, never words. `AiSettings` has one row.

## Integrations, implemented

- `WorkEvent` holds what happened to tasks, projects and requests, by id. Triggers on `TaskActivity`, `ProjectUpdate` and `RequestEvent` fill it. Kept 30 days.
- `Webhook` and its `WebhookDelivery` rows, also kept 30 days. Secrets are worked out, never stored (ADR 0026).
- `CodeConnection` is a repository of a project, and `CodeLink` a commit or pull request on a task. A connection has a repository exactly when it has been heard from.
- `ApiKey` and `CalendarFeed` hold only hashes.

## Joining, leaving and equipment, implemented

- `StaffTemplateStep` holds the standard steps of a company. Without any, those of the nearest company above count, else the ones in `default-steps.ts`.
- `StaffChecklist` has at most one open row for each person, by a partial index. `StaffStep` is a copy, so standard steps can change without changing what goes on.
- `Equipment` is never deleted, only retired. `EquipmentLoan` is its history; a partial index allows one open row for each thing.

## Shifts, implemented

- `Shift` without a person is open; without `publishedAt` it is a draft. The end may pass 1440, on the next day. The database checks its times.
- `ShiftOffer` says who would take an open shift. The rows go when someone gets it.
- `ShiftSwap` asks a colleague to take a shift, perhaps for `returnShift`. `closedAt` is empty exactly while it is asked or accepted. The database allows one open swap for each shift.

## HR cases, implemented

- `HrCase` is about one person, `HrCaseHandler` says who handles it, and `HrCaseEntry` holds each thing written. `shared` opens an entry to the person.
- `keepUntil` is set exactly while a case is closed; the database checks it. Deleting a case deletes its entries and releases its files.
- `UserToken.handed` marks a link that someone else passes on. Using one sets `User.hrHiddenSince`, which hides older cases from that account, and keeps the password hash from before the first one in `User.earlierPasswordHash`. Both are cleared together.

## Automations, implemented

- `Automation` keeps its settings as JSON. The API checks them when they are saved and again before each run, because a status or person may have gone since.
- `AutomationRun` is unique per automation and what set it off. Kept 90 days.
- `TaskActivity.automation` and `TaskComment.automation` are filled by the database from `spotwork.automation`, which `PrismaService` sets in every transaction of a run.

## Changing the schema

1. Edit `schema.prisma`, then `npm run db:migrate:dev -- --name what_changed`.
2. Read the SQL. Add anything Prisma cannot express, and do not let it drop the
   hand-written rules at the end of the first migration.
3. Migrations must work while the previous release is still running: add, deploy,
   backfill, and only then remove.

## Later phases, planned

Tables are added with the module that uses them. Everything below carries
`organisationId`, so the existing access filters apply unchanged.

```mermaid
erDiagram
  Portfolio ||--o{ Project : groups
  Project ||--o{ ProjectMember : ""
  Workflow ||--o{ WorkflowStatus : ""
  Workflow ||--o{ Project : governs
  Project ||--o{ Task : ""
  Task ||--o{ Task : "subtask of"
  Task ||--o{ TaskDependency : ""
  Task ||--o{ TaskAssignee : ""
  Task ||--o{ TaskComment : ""
  Task ||--o{ CustomFieldValue : ""
  Meeting ||--o{ MeetingParticipant : ""
  Meeting ||--o{ Recording : ""
  Recording ||--o| Transcript : ""
```

| Phase | Tables |
|---|---|
| Not scheduled | Portfolio, CustomField |
| 3 | Meeting, MeetingParticipant, Recording, Transcript |
| 5 | DocumentComment, Integration |
