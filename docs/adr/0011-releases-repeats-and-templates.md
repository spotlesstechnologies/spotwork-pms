# 0011: Epics, releases, repeating tasks and templates

Accepted, December 2026.

## Epics and releases are not task types

An epic is its own record, like a milestone, rather than a task that contains tasks. It has no assignee,
status column or due date, so treating it as a task would have needed exceptions on every board, list and
figure. Only main tasks carry an epic or a release; subtasks follow, exactly as they do with sprints.

## A release is a record

Marking a release as out moves its open tasks elsewhere and then fixes it: its name, date and tasks can no
longer change, only the notes. SpotWork records the release. It does not deploy anything.

*Cost:* a finished task that is reopened after its release stays listed in it. That is deliberate, because it did
go out, but the release then shows an open task. Follow-up work belongs in a new task.

## Repeating tasks run inside the API

Every API instance looks for due rules every ten minutes. Each rule is handled under its project's lock and
looked up again once the lock is held, so any number of instances create one task per day between them. This
needs no queue or separate worker.

- Days are counted from the first one, so a monthly rule on the 31st uses the last day of short months and returns to the 31st.
- After an outage only the most recent day gets a task. Ten missed days do not produce ten tasks.
- Nothing is created while the project is on hold, finished or archived.
- The tasks are ordinary ones. Changing a rule does not change tasks it has already created.

*Cost:* a task can appear up to ten minutes after midnight, Lagos time.

## A template is a copy

It is stored as one JSON document holding statuses, labels, epics, milestones and, if wanted, tasks. Dates
become a number of days after the project's first. Changing the project later does not change the template.

A template can be seen by everyone who creates projects in the organisation, including people who cannot open
the project it came from. So it never contains names of people, comments, costs, risks or sprints, and the
form warns that titles, descriptions and checklists are copied word for word.

*Cost:* the document needs its own version number. If its shape changes, older ones must be converted when read.
