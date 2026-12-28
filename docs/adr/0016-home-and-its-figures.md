# 0016: Home and its figures

Accepted, December 2026.

## Each task is in one group

The ring on Home and on the Executive overview counts each task once: completed, blocked, in progress or pending. Blocked
means its status is called "Blocked", or it waits for a task that is still open; that comes before in progress and pending.
Cancelled tasks are left out everywhere. Overdue cuts across the groups, so it is a figure of its own and not part of the ring.

A project's progress is its completed tasks as a share of all that were not cancelled. It is counted, never typed in.

The API holds these rules once, in `src/projects/workflow.ts`. The lists use the same rules as the figures, so a figure
and the list it opens cannot disagree.

## "Mine" and "All I can see"

Home shows one person's work or everything they may see. Whoever may open the Executive overview starts with everything. The figures of
others are totals of work, never a ranking of people.

## The arrangement belongs to the person

It is saved with the account, so it is the same on every computer. The API keeps names of panels without knowing them.
A panel added later appears by itself, and the name of one since removed is passed over.

## Recently opened stays in the browser

Names of projects and tasks can be confidential and computers are shared, so the list lasts as long as the tab, is never sent
anywhere, and is wiped on signing out.

## Narrowing the executive dashboard

The dashboard can be narrowed to a company, a department and the date tasks are due. A task belongs to the departments of the
people it is given to, not to that of its project; one nobody has belongs to none. A project counts for its own department and
for any whose people have a task in it that was not cancelled. "Next 7 days" and "Last 7 days" both include today. "Overdue"
means open and late, as everywhere else, so nothing completed is left under it.

The API applies this in one place for figures and lists. The choice is kept in the address, and each figure passes it on to the
list it opens, which shows it and can clear it. A department the caller may not see matches nothing.
