# Implementation backlog

Follows the phases of the Unified Enterprise brief. What exists already is in [AUDIT.md](AUDIT.md). Within a phase, the order is
that of use to staff. A phase finishes when its acceptance criteria pass as automated tests.

## Phase 1: Visual transformation. Done, after the owner's prototype of the staff app

Design system, shell, search, Create menu, Home, the Executive overview.

- Every figure on Home and on the overview opens the list behind it, and the two agree.
- Every screen passes the automated accessibility rules in both themes.

## Phase 2: Core project management. Next

Projects, tasks, boards, sprints, workflows, reports and activity work. Still to do:

1. Dependencies between projects; portfolios; archive of tasks.
2. Rich text, acceptance criteria, custom fields, more kinds of work item.
3. The activity centre: filters, save, snooze and archive.
4. Burnup, cycle time and lead time; test cases.

Acceptance criteria:

- A project's work is invisible, in lists, search and direct links, to anyone who is neither a member nor holds a covering permission.
- Two people moving cards on one board at once never lose or duplicate a card.
- A task cannot depend on itself through any chain.
- A status change that the workflow does not allow is refused by the API.
- A completed sprint's figures never change, whatever later happens to its tasks.
- A release that is out never changes, except for its notes.
- A repeating task is created once for its day, however many servers are running.
- A daily report is read only by its author, their line manager, and roles covering where they mainly work. Nobody reviews their own.
- Every figure on the CEO dashboard opens the list of records behind it, and the two agree.
- Changing many tasks at once changes only those the person may change, and says which were left.

## Phase 3: Enterprise communication

Chat, notifications, files and events work. Still to do:

1. Calls and meetings of more than eight people. Smaller ones work, with cameras and screen sharing. *Needs a LiveKit server: the owner chooses LiveKit Cloud or one of their own.*
2. Files, tasks and tabs of a channel; scheduled messages; polls.
3. Day and week calendar; rooms.

- Removing someone from a private channel stops delivery to their open connections at once.
- A message sent during a disconnection appears once after reconnecting.
- Recording cannot start until every participant has been told.

## Phase 4: Workforce and executive management

Requests and approvals, leave, attendance, timesheets, goals, reviews, reports and exports work. Still to do: a chart of the organisation, an Operations dashboard, planning of shifts, equipment, checklists for joining and leaving, HR cases, approval gates in workflows.

- Nobody can approve their own request.
- Online presence is never an input to a performance figure.
- Revenue and expenses appear only from a verified source.

## Phase 5: Enterprise productivity

Forms, surveys, polls, the knowledge base, notes and whiteboards work. Still to do: folders and versions for uploaded documents, files as answers in forms, reminders to check in on goals.

- A document is found and opened only by those it is shared with.

## Phase 6: Enterprise intelligence

SpotWork AI works, once a key is set. Automations work. Still to do: search inside files and documents, Microsoft Entra ID, Google Drive and OneDrive. GitHub, GitLab, webhooks, keys for programs and one-way calendars work.

- The assistant answers only from records the asker could open.
- It has no action that changes employment, status or pay.
- An automation runs with its owner's permissions and cannot trigger itself forever.
- *Needs:* provider keys and application registrations.

## Phase 7: Production readiness

Built: files for one server, backups with a rehearsed restore, checks and figures for monitoring, a restricted database role, a load test, download of one's own data, removal of old records of signing in.
Still to do: a first real start with Docker, multi-factor sign-in if the owner wants it back, Azure templates, staging, rules and erasure for people who left, penetration test, screen reader review.

- A restore into an empty environment is timed and checked against the source.
- A failed release returns to the previous version without data loss.
