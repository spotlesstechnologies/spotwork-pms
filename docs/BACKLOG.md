# Implementation backlog

Each phase finishes when its acceptance criteria pass as automated tests.

## Phase 1: Foundation. Done

See DEVELOPMENT_PROGRESS.md.

## Phase 2: Project management. Done

Attachments follow with file storage in Phase 3. Parts of the brief that were never in this list are in
DEVELOPMENT_PROGRESS.md under "Left out of Phase 2".

1. **Workflows and projects**: statuses, members, workflow editor, templates, milestones, risks, budgets.
2. **Tasks**: ids such as `EAT-142`, assignees, subtasks, dependencies, comments, history, checklists, labels, mentions, watchers, recurrence, attachments.
3. **Views**: list, board, calendar, timeline and Gantt.
4. **Agile**: backlog, epics, sprints, points, velocity, burndown, releases.
5. **Daily reports**: submit, review, overdue. Attachments and notifications come with Phase 3.
6. **CEO and Operations dashboards**: delivery figures and drill-down, trends, daily report summary.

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

## Phase 3: Communication

1. **Chat** with live updates: channels, threads, direct and group messages. Done.
2. **Notifications**: in the app, by email and in the browser, with choices and reminders. Done.
3. **File storage** with malware scanning; attachments on tasks, reports and messages; voice notes. Done.
4. **Calendar events**: invitations, answers, availability, repeats, reminders, company calendars. Done.
5. **Calls and meetings** with LiveKit; screen sharing.

Acceptance criteria:

- Removing someone from a private channel stops delivery to their open connections at once.
- A message sent during a disconnection appears once after reconnecting.
- Recording cannot start until every participant has been told.
- *Needs:* LiveKit (cloud or self-hosted), TURN, object storage, a scanner.

## Phase 4: Workforce

Attendance, timesheets, leave, reviews and OKRs, multi-level approvals, operational reports, exports.

- Nobody can approve their own request.
- Online presence is never an input to a performance figure.

## Phase 5: Enterprise intelligence

Documents and wiki, automation builder, global search, SpotWork AI, Entra ID, Google, GitHub and GitLab.

- The assistant answers only from records the asker could open.
- It has no action that changes employment, status or pay.
- An automation runs with its owner's permissions and cannot trigger itself forever.
- *Needs:* provider keys and application registrations.

## Phase 6: Production readiness

Azure templates, staging, load tests, monitoring and alerts, a rehearsed restore, retention and
data-subject tools, rollback, penetration test, screen reader review.

- A restore into an empty environment is timed and checked against the source.
- A failed release returns to the previous version without data loss.
