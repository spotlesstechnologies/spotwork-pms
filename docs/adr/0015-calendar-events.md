# 0015: Calendar events

Accepted, December 2026.

## Private unless put on a company calendar

An event is seen by its organiser and the people invited. As with direct messages, no role opens it, the CEO's and
administrators' included.

Whoever holds `channel.manage` for a company or department can put an event on its calendar. Everyone who works
there then sees it, also in the companies beneath. That is an act of authority, so it is in the audit log. What people do
in their own calendars is not.

## One row for a whole series

A repeating event is stored once, with its rule, and its days are worked out when someone looks. Nothing has to be
created ahead of time, and a series may run for ever. A cancelled day is a row in `EventSkip`.

The price is that a change applies to every day, past ones included, and a single day can be cancelled but not
moved. Moving a series brings back its cancelled days and asks everyone to answer again, because
those answers were about other times.

## The clock is that of Lagos

Events are written and shown in Lagos time, like the company's working day everywhere else. Someone whose computer is set to
another zone is told so in the form. Lagos has no daylight saving time, so a weekly event never shifts.

## Free or busy

Anyone may ask when the people they work with are busy. The answer holds times only, never a title, a place or who else
is there. It counts private events and accepted or unanswered invitations. A company event makes busy only its organiser and
those invited, not everyone whose calendar shows it.

## Reminders

A job runs each minute. Each reminder carries the event and its start as a key that is unique for each person, so several servers
give it once. If the API is down when a reminder is due, it is given late, and not at all once the event has begun.
