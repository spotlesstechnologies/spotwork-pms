# Development progress

Updated 28 December 2026. The phases are now those of the Unified Enterprise brief: see
[docs/AUDIT.md](docs/AUDIT.md) for what it asks and what exists, and [docs/BACKLOG.md](docs/BACKLOG.md) for the order.

**Phase 1, the visual transformation, is built on the branch `redesign`.** The staff app follows the owner's
prototype (`SpotWork_Staff_Frontend.html`) in looks, with real data throughout. The earlier version is on `main`. Earlier work, described below by the older phase numbers, is all kept.

## Works now

| Area | Delivered |
|---|---|
| Dashboard | Welcome, five figures that open their lists, projects with progress, tasks by status, schedule, calendar, own tasks, activity, what is coming up, quick actions. My work or everything I can see. Each person chooses the panels and their order |
| Getting around | Navy sidebar with views, favourites and recently opened; search for records, pages and actions with `Ctrl K`; one Create menu; keyboard shortcuts that can be switched off |
| Boards, Sprints, Roadmap | One page each across all projects: the board of a chosen project, running and planned sprints with progress, and the timeline of projects and milestones |
| Meetings | The next 60 days, scheduling, answers, and Join when the organiser gave a link to a call elsewhere |
| Documents | Every file a person may open, from tasks, conversations and reports, with search. Files of direct messages are listed only for the people in them |
| Document library | Folders in folders for private, company, department and project files. Every version of a document is kept and can be used again; deleted documents wait 30 days in a bin. Staff app only |
| Activity | What changed in the projects a person can see, by everyone or in their own tasks |
| Accounts | Email invitations, sign-in, password reset and change, device list, sign-out |
| Organisations | Parent, subsidiaries, brands to any depth; departments; teams; archive and restore |
| People | Directory with search, profiles, several positions per person, reporting lines, invite, edit, suspend, reactivate, deactivate |
| Access | 15 built-in roles, custom roles, grants per organisation, department or team, expiry, no-escalation rules |
| Admin portal | Follows the owner's prototype of the executive portal, with real data only: dashboard, a page for each company and project, Operations Command, boards, meetings, calendar, requests, notifications and settings. Leaders assign tasks, register risks, start projects with their owner and people, chat, call and schedule meetings there. Tasks, staff, reports and the audit log can be exported |
| Executive overview | Headcount by organisation and department, employment, work mode, structural gaps |
| Security | Sign-in attempts, live sessions, forced sign-out, append-only audit log, system health |
| Projects | Create, people with manager, member or viewer rights, owner, stage, health, dates, archive |
| Tasks | References such as EAT-4, type, priority, dates, estimate, several assignees chosen only by the project's managers and leaders, subtasks, dependencies, comments, history |
| Board and lists | Ten-status workflow enforced by the API, drag and drop, keyboard and touch menu, search and filters, My work |
| Workflow editor | Managers add, rename, reorder and delete statuses, and choose the moves allowed. Tasks in a deleted status move with it |
| Milestones and labels | Per project, run by its managers. Progress per milestone; filters on the board and list |
| Task panel | A task opens beside the list, board or timeline it was clicked in. The address keeps it, so it can be shared, and the back button closes it. It can be copied, with its checklist, labels and people |
| Many tasks at once | Choose up to 100 in a list and change their status, priority, dates, people, sprint and more. Each one keeps its own rules and history, and those that cannot change are named with the reason |
| Saved views | Filters, order and grouping of a task list kept under a name, for yourself only |
| Project overview | Health, figures, updates written by the managers, who has how much, risks and milestones on one page. Files and discussion have tabs of their own |
| Workload | Open tasks and estimated hours for each person, across the projects one may see. A help for planning, never a score |
| Checklists and mentions | Steps inside a task, with who ticked them. Typing @ in a comment names someone in the project, who sees it on Home |
| Risks and budgets | Risks by likelihood and impact, with an owner and review date, and a list across projects for leaders. Budget and costs, for managers only |
| Backlog and sprints | Ordered backlog, points, one running sprint per project, burndown, and a fixed record of each completed sprint |
| Epics and releases | Progress for each; a release fixes what went out and moves the rest on |
| Repeating tasks | Daily, weekdays, weekly or monthly, with a pause. One task a day at most, even after an outage |
| Watching | Follow any task you can see, with a list of the ones you follow |
| Templates | Save a project's shape and tasks, and start others from it with the dates worked out |
| Calendar | Month view of due dates and milestones, for one project, my work, or everything I can see. A list on phones |
| Events | Invite people, see whether they are free, answer yes, maybe or no, repeat, cancel one day or all, reminders. Company and department calendars. What is coming up shows on Home |
| Timeline | Bars for tasks and milestones with the lines between tasks that wait for each other, and one chart of every open project. Each has a table behind it |
| Daily reports | Tasks filled in automatically, late and missing reports, comments, approve or ask for changes, daily summary for leaders |
| Chat | Public, private, project and announcement channels, direct and group messages. Only administrators create channels and add people to them. Threads, mentions, reactions, edits, pins, saved messages, forwarding, search, mute, do not disturb |
| Live updates | Messages, typing, read receipts and who is online appear at once. Messages written while offline are sent once the connection is back |
| Notifications | A bell on every page, a full list, emails and browser notifications. Each person chooses which, by topic |
| Reminders | Tasks due tomorrow or overdue, late work to the project's owner, the day's report, and missing reports to managers |
| Calls | By voice or video, between two people or with everyone in a group or channel, up to eight at once, in the staff app and the admin portal. Screen sharing, do not disturb, missed calls, joining a call that is going on, a window that can be moved |
| Files | On tasks, daily reports and messages: choose, drop or paste. Pictures show in chat. Only those who can see the task, report or conversation can open them |
| Voice notes | Recorded in chat, up to ten minutes |
| Delivery figures | For the CEO and Operations, by company. Every figure opens the list it counts. Twelve weeks of tasks created, finished and still open on the Executive overview |
| Requests and approvals | Kinds of request with their own stages, given to the line manager, the head of department or a named person. Approve, decline or ask for changes; pass on after three days; a colleague to stand in; files and full history |
| Leave | Ask for days or half days, see what is left, call it off, who is away. Holidays and weekends are not counted. HR sets up kinds of leave and corrects balances with a reason |
| Attendance | Clock in and out, corrections that someone else agrees to, a view of the day for managers. Nothing is recorded that people did not enter themselves |
| Timesheets | Hours on tasks and other work by the week, sent for approval. Approved hours can be exported for payroll as CSV |
| Forms, surveys and polls | Eight kinds of question, conditions, templates, anonymous answers, results with charts, CSV. An answer can start a request |
| Goals and KPIs | Objectives for a company, department, team or person, with key results, check-ins and pace. A key result can follow a project. Weekly or monthly KPIs, entered or worked out. In the admin portal, "Performance & KPIs" shows those of companies, departments and teams, never personal ones |
| Joining and leaving | Checklists for people who start or leave, from the standard steps of each company. Everyone sees and ticks only their own steps and is reminded. When someone leaves: what stays behind, and handing over people, projects and tasks to a colleague. No account changes by itself |
| Organisation chart | Who reports to whom, drawn from the line managers in the profiles, for the people one may see |
| Shift planning | Who works when, a week at a time. Drafts are seen only by those who plan; publishing tells people. Two shifts at once are refused; leave, holidays and short rest give a warning. People can offer for open shifts, and swap shifts with a colleague; the planner decides. Own shifts show in the calendar, and in calendar apps that follow it |
| HR cases | Confidential records about one person, read by HR only: not by the CEO, administrators or managers. Anyone can write to HR, or to one person there. HR shares what the person should read. Closed cases can be deleted after the day until which they are kept. After a password link that someone else made, older messages stay hidden until the person proves who they are |
| Equipment | What belongs to each company, by the number on its label, and who has it. The person confirms that they got it. The history stays, and the leaving checklist lists what must come back |
| Reviews, feedback and development | Written by the line manager beside what the person wrote, never scored by SpotWork. Thanks for all to read, private feedback, development plans |
| Reports and analytics | 16 figures, each with its definition, by week, month, company, department, project or person. Own reports, saved or shared, a forecast for projects, and PDF, Excel and CSV |
| Knowledge base | Spaces for a company, department or project. Pages in a tree with headings, tables, checklists, code, pictures and files. Drafts, review before publishing, every version kept, comments, search in what was published |
| My notes | Notebooks, pins, reminders, sharing with chosen people, links to a project or event, bookmarks. Nobody else can open them, whatever their role |
| Whiteboards | Sticky notes, shapes, lines, drawing by hand, templates. Several people draw at once and see each other's pointers. Comments. Private until shared |
| SpotWork AI | Answers questions about what the person may open, summarises, and suggests tasks, risks, comments and notes that wait for a yes. Off until a key is set and an administrator turns it on |
| Automation Centre | Rules of a project, built from ten templates or from nothing: when, only if, then. History, failures, trying again, on and off. The admin portal shows those of every project one manages |
| Integrations | Commits and pull requests from GitHub and GitLab on the tasks they name; signed webhooks with retries and a list of messages; keys for own programs; a private address to follow one's calendar in Google Calendar, Outlook or Apple Calendar. The page in the admin portal says "Connected" only for what has really worked |
| Own data | Everyone can download what SpotWork holds about them, after typing their password |
| Running it | Files for one Linux server, nightly backups with a checked restore, health checks and figures for monitoring, a database role that cannot change tables or the audit log. System health in the admin portal shows it. Not yet run on a server |
| Interface | Shared design system, light and dark, phone layouts, organisation switcher |
| Delivery | Migrations, seed data, OpenAPI contract, first-owner command, Dockerfiles, Compose, three CI pipelines |

## Test results, 31 December 2026

Run on Windows 11, Node 24.24.

| Suite | Result |
|---|---|
| Backend unit | 50 passed |
| Backend API and database, real PostgreSQL | 465 of 466 passed in the full run, with the document library. The other expected the wrong list of companies; the test was corrected and all 16 of the library then passed |
| Frontend unit, admin unit | 104 and 7 passed |
| Browser, workspace | 67 of 69 passed in the full run. The two for the library showed that its page did not open. After the fix both passed, with ten others that use documents, files and projects; the rest were not repeated |
| Browser, admin | All 26 passed |
| Types, lint and builds, all three | Clean |
| `npm audit`, production dependencies | 0 vulnerabilities, after adding Socket.IO, web-push and the Azure storage client |

Every Phase 2 acceptance criterion in docs/BACKLOG.md is covered by these tests: project privacy, simultaneous board moves,
circular dependencies, refused status changes, report privacy and review, completed sprints and releases that never change, repeating tasks that
never double, and dashboard figures matching their lists. So are the two for chat: someone removed from a private
channel hears nothing more at once, and a message written while disconnected appears exactly once.

Automated WCAG checks run inside the browser tests, on every main screen in both themes. To check
the tests themselves, three access and session rules were deliberately broken in a copy; nine tests failed, as they should.
The browser results are from the built applications.

The first full browser run with shift planning showed two real faults, both now fixed. Opening a conversation at the moment an answer in it was being saved could
make the answer fail with "Not sent"; a server test now forces that moment. And a click made while the next week of the shift plan was still loading was used for the week before; the plan now waits.

In an earlier full run, with automations, one of the 59 workspace tests failed: the new one opened a page before it had signed in. Corrected, it passed. An admin test had shown a real fault, now fixed and tested:
the list of messages of a webhook could say "Waiting" for ever. In an earlier one, 49 of the 53 workspace tests passed. The other four looked for a link called "Board" and now also found "Whiteboards". They were made exact, and their files passed when
run again. The new tests had first shown tick boxes too small for a finger, now larger. Reading the rules again showed that someone who had left a project was still told of comments on its
pages. That is fixed, and has a test.

The test of feedback had stopped twice in an earlier run, and was right to: it signed in as a
contractor, who could not choose the colleague. Looking into it showed a real fault, now fixed: the API let contractors write to, and read thanks about, people
outside their own directory.

The updates for requests, workforce, forms, goals, reports, knowledge, notes, whiteboards, SpotWork AI, integrations and automations were rehearsed on an older database with data in it. Nothing that was there changed, except that employee profiles
gained an empty column. Undoing them, as described in docs/AUDIT.md, and applying them again was rehearsed too, and showed two gaps in those instructions, now closed.

Opening tasks in a side panel first broke nine of these tests. Eight only needed the panel closed before going on; one showed a real
fault, now fixed: Escape in the list of names in a comment closed the whole task.
In the last full run one of the 39 stopped because the accessibility scanner hung in a tab of its own. The scanner no longer opens one,
and that file passed when it was run again.

An earlier browser run failed three tests. One was a real fault, now fixed: the
burndown chart pushed the page sideways when the window narrowed. The other two, a browser crash and an accessibility scan
that ran out of time, happened while the computer was short of memory, and passed when both suites were run again.

The update to sprints and password-only sign-in was rehearsed on a test database that already held projects and someone
enrolled in MFA. Only the MFA records went, that person signed in with their password, and repeating the update is harmless.

## Not verified

- **SpotWork on a server.** What was and was not tried is at the end of docs/OPERATIONS.md.
- **Docker images, Compose and the GitHub Actions pipelines have never been run.** Neither Docker nor a GitHub repository was available.
- **Email over SMTP** has not been sent to a real server. Messages were written to files.
- **Real browser notifications.** Encryption, delivery and the browser's side are each tested, but against a stand-in for the services of Google, Mozilla, Apple and Microsoft. Turn it on in Settings and have a colleague assign you a task to try the real one.
- **The real virus scanner.** Windows would not allow ClamAV to run on this computer. SpotWork's side is tested against a stand-in that speaks the same protocol. Before real use, start it with Compose and upload the harmless EICAR test file, which must be refused.
- **The real GitHub, GitLab, Google Calendar and Outlook.** Their messages were imitated, with real signatures. They need SpotWork on a public https address, which it does not have yet.
- **SpotWork AI with the real Claude.** All tests use a stand-in that speaks the same protocol. How good the answers are can only be judged with a key.
- **Azure itself.** Storing, reading back and deleting a 24 MB file worked against Azurite, Microsoft's local copy of Azure Blob Storage, but not against a real account.
- **Voice notes from a real microphone**, and playing them on an iPhone. The tests record a beep made by Chromium.
- **Several API instances at once.** Live updates are built to pass between them through PostgreSQL, but only one instance has been run at a time.
- No screen reader review or independent security review. A short load test with 100 people had no failures; its limits are in docs/OPERATIONS.md.

## Known limits

- The administration portal follows the prototype the owner supplied in December 2026. Its invented figures were not copied.
- Finance has a page in the admin portal that says "Not connected". It needs a real source first.
- Still missing from that prototype: the attendance export.
- The dashboard filters (company, department, task due) do not reach revenue, business units, key reports or the calendar. Projects are not narrowed by due date.
- The dashboard has no meeting buttons, and the overview shows no revenue or expenses, because nothing stands behind them yet.
- Panels on the dashboard can be hidden and moved, but not resized. People are shown by their initials: there are no pictures yet.
- The search does not look inside files. Messages are searched in Chat.
- **Sign-in is by password alone.** Multi-factor authentication was removed at the owner's request on 27 December 2026,
  though the brief asks for it. See docs/SECURITY.md for what that means before real staff data goes in.
- The primary navigation shows only finished modules, so most sections of the brief are absent.
- Person pickers list the first 100 people of the chosen organisation. Replace with a search box before any company passes that.
- Removing a position does not remove roles held there. The screen says so; they are removed separately.
- Rate limits are per API instance.
- In development mode, two workspace browser tests once timed out opening the sign-in page. A fresh start passed both
  and the page opened in under three seconds. The cause was not found. The computer had under 1 GB of memory free, which
  may be why. If pages hang, restart `scripts\dev.ps1`.
- Tests print a `client.query()` deprecation warning; its source has not been traced.
- `effect` and `mysql2` are overridden in the backend's `package.json` to patch advisories in Prisma's tooling. Remove when Prisma updates.
- Version control is local only. There is no copy on GitHub.
- **Development has no virus scanner** unless you set one up. Files are then marked "not checked for viruses". Production refuses to start without one.
- The document library has no previews, and documents cannot be moved from one place to another. The private files of someone who leaves stay closed to everyone.
- Files are limited to 25 MB. Films are sent as downloads, and documents have no preview.
- Forwarding a message passes on its text, not its files. Comments on tasks cannot carry files; add them to the task.
- Files in the `STORAGE_DIR` folder are not encrypted by SpotWork. Azure encrypts what it stores.
- Events use Lagos time only, and the calendar has a month view only.
- Changing a repeating event changes all of it. One day can be cancelled, not moved.
- An event you decline leaves your calendar. Its page still opens from the notification, where you can change your answer.
- People who see an event on a company calendar are not notified of it unless they are invited. Contractors see only events they are invited to.
- There are no team calendars and no exchange with Google or Outlook calendars (Phase 5).
- Chat search shows the newest 50 matches and reads every message it may search, so it will slow down with years of messages. It then needs a text index.
- Calls need `https`, except on the computer that runs SpotWork. Between different networks they need a STUN server, and often a TURN relay, neither of which is set up. See docs/adr/0030-calls.md.
- Nobody, administrators and the CEO included, can read other people's private conversations. See docs/adr/0012-chat-and-live-updates.md.
- Contractors and guests see only the channels they are added to.
- Reading a channel also clears mentions inside its threads.
- The board refreshes every 15 seconds rather than instantly.
- On iPhones and iPads, browser notifications work only once SpotWork is added to the Home Screen. That is Apple's rule.
- Nobody is told of new due dates, sprint changes, checklist items or being added to a channel.
- A new device is recognised by its browser and system, so a second Windows computer with Chrome gives no warning.
- Times recorded in a development database before this version show one hour early. Running `scripts\dev.ps1` on a computer set to Lagos time had stored them an hour off. A server set to UTC was never affected.
- Reports are expected Monday to Friday from active staff who have a manager. Public holidays and agreed leave are left out.
- An unsent report is lost if the page is closed. Reports can be written up to seven days late.
- Tasks cannot be dragged to another day on the calendar, nor bars on the timeline. Clicking a bar opens a form for its dates.
- The trends count tasks as they stand now. A task that was finished and then reopened counts as open all along.
- Sprints cover one project, and one runs at a time. Tasks move between sprints through a menu, not by dragging.
- A sprint does not complete itself on its last day; a manager completes it.
- Repeating tasks appear within ten minutes of midnight in Lagos, and do not skip public holidays.
- A template cannot be edited. Save a new one and delete the old. It leaves out repeating tasks.
- Comments cannot be edited, and descriptions cannot mention anyone.
- Checklist items stay in the order they were added.
- Budgets hold one currency each, with no exchange rates, so there is no company total. Costs are typed in, not taken from an accounting system.
- The board loads every open task at once.
- A workflow status that holds tasks cannot change between open, finished and cancelled. Add another status and delete the old one.
- Someone removed from a company keeps their projects until a manager removes them. Suspending or deactivating them ends all access.
- Someone without a line manager, as the CEO usually is, cannot send a request that a line manager decides.
- The stages of a request come one after another, never side by side. Leave does not carry over to the next year by itself.
- Planned shifts do not change the hours expected in attendance. Forms cannot ask for a file.
- Nobody is reminded to check in on a goal. Reports are not sent by email on a schedule.
- The forecast assumes that no work is added. It is a range, not a promise.
- Two people cannot write in one page or note at the same moment. The second is told, and keeps their text to copy. Whiteboards do work live.
- Notes and whiteboards hold no pictures. A whiteboard holds 5,000 things, a space 2,000 pages.
- The knowledge base reads every page it may search, as Chat does, so it will need a text index one day.
- The full test run needs about 2.5 GB of free memory. With less, browsers and Prisma fail to start.

## Left out of Phase 2

The brief also names these for projects and tasks. None of them exists yet:

- Custom fields, escalation rules beyond the one for late tasks, and approval requirements in workflows.
- Rich text. Descriptions and comments are plain text.
- Workload, roadmap and portfolio views. The projects timeline covers part of the last two.
- Dependencies between projects, project objectives, and grouping projects into portfolios.
- Acceptance criteria as a field, test cases, burnup charts.

## Not started

Calls of more than eight people, enterprise search,
integrations with Google Drive, OneDrive, Figma, Vercel and Azure, single sign-on, and Azure infrastructure. Order and acceptance criteria are in
[docs/BACKLOG.md](docs/BACKLOG.md).

## Next steps

1. The owner chooses where SpotWork runs, a domain and a mail account. Then a first start with test data, following docs/OPERATIONS.md.
2. Calls of more than eight people need a LiveKit media server. Windows does not allow it to run on this computer, so the
   owner must first choose where it runs: LiveKit Cloud, or a server of their own.

## Picking this up again

Read `docs/ARCHITECTURE.md` and `docs/adr`, run `scripts\dev.ps1`, and copy the pattern in
`src/organisation/departments.service.ts` (or `src/projects/tasks.service.ts` for project data): resolve the scope, check, change, audit, all in one transaction.
