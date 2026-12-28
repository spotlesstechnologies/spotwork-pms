# 0027: Automations

Accepted, December 2026.

An automation belongs to one project: **when** something happens, **only if** some conditions hold, **then** up to five steps are done in order.

## It works as a person

- Whoever last changed it, or switched it on, answers for it. Each step goes through the same services as the screens, with the rights that person has at that moment. When they no longer manage the project it fails and says so, until another manager takes it over.
- So it cannot see, change or tell more than that person could. It cannot touch people's records, leave, reviews or pay: there is no such step.
- The history of a task and its comments name the automation, not the person. The database fills that in from the transaction, so no service can forget it. The audit log names both.

## What sets it off

- Changes to tasks and approved requests come from `WorkEvent`, filled by database triggers (ADR 0026). Rules are found in the transaction that marks an event as handled, so none is lost or taken twice.
- Dates and the clock are looked at every minute. What came due in the night is told from 08:00, Lagos time. The same task and date set a rule off once. After an outage of more than a day a schedule waits for its next time.
- Requests: only by someone who looks after requests of that kind, and never confidential kinds, because the project's people then read the title.

## It cannot run for ever

What an automation does carries a depth. At three it sets nothing more off.

## When it fails

What a rule of SpotWork forbids, such as a move the workflow does not allow, fails at once. A fault of SpotWork's own is tried again after 1 and 10 minutes. A repeat goes on after the last step that worked.
Between doing a step and noting it the server could stop; that one step may then be done twice. The person is told of the first failure in a row, and at ten the automation is switched off.
History is kept for 90 days.

## Left out

Summaries of the whole company, steps that send email outside, and steps that wait. Reports sent by email are a matter for the report builder.
