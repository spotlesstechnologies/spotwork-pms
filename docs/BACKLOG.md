# Implementation backlog

Follows the phases of the Unified Enterprise brief. What exists already is in [AUDIT.md](AUDIT.md). Within a phase, the order is
that of use to staff. A phase finishes when its acceptance criteria pass as automated tests.

## Phase 1: Visual transformation. Done, after the owner's prototype of the staff app

Design system, shell, search, Create menu, Home, the Executive overview.

- Every figure on Home and on the overview opens the list behind it, and the two agree.
- Every screen passes the automated accessibility rules in both themes.

## Phase 2: Core project management. Next

Projects, tasks, boards, sprints, workflows, reports and activity work. Still to do:

1. A task opens in a drawer beside the list or board.
2. Changing many tasks at once, copying a task, saved views, grouping and sorting.
3. An overview, files and discussion tab for each project; status reports; archive of tasks.
4. Workload; dependencies between projects; portfolios.
5. Rich text, acceptance criteria, custom fields, more kinds of work item.
6. The activity centre: filters, save, snooze and archive.
7. Burnup, cycle time and lead time; test cases.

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

1. Voice and video calls, meetings and screen sharing. *Needs a LiveKit server: the owner chooses LiveKit Cloud or one of their own.*
2. Files, tasks and tabs of a channel; scheduled messages; polls.
3. Day and week calendar; rooms.

- Removing someone from a private channel stops delivery to their open connections at once.
- A message sent during a disconnection appears once after reconnecting.
- Recording cannot start until every participant has been told.

## Phase 4: Workforce and executive management

Approval engine first, since the rest use it. Then leave, attendance, timesheets, a chart of the organisation, an Operations
dashboard, performance reviews, exports.

- Nobody can approve their own request.
- Online presence is never an input to a performance figure.
- Revenue and expenses appear only from a verified source.

## Phase 5: Enterprise productivity

Documents, wiki, notes, forms and surveys, whiteboards, goals and KPIs.

- A document is found and opened only by those it is shared with.

## Phase 6: Enterprise intelligence

Automation, SpotWork AI, search inside files and documents, Microsoft Entra ID, Google, GitHub and GitLab, report builder.

- The assistant answers only from records the asker could open.
- It has no action that changes employment, status or pay.
- An automation runs with its owner's permissions and cannot trigger itself forever.
- *Needs:* provider keys and application registrations.

## Phase 7: Production readiness

Multi-factor sign-in if the owner wants it back, Azure templates, staging, load tests, monitoring and alerts, a rehearsed restore, retention and
data-subject tools, rollback, penetration test, screen reader review.

- A restore into an empty environment is timed and checked against the source.
- A failed release returns to the previous version without data loss.
