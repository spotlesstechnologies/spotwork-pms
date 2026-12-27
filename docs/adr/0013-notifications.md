# 0013: Notifications

Accepted, December 2026.

## A notification is written with the change that causes it

`NotifierService.tell` adds rows to `Notification` in the same transaction as the change. So nobody is told of
something that was undone, and nothing is lost if the server stops a moment later. The row is also the queue
for its email and browser notification: `emailAt` and `pushAt` say when each is due, and are empty once it has gone.

A separate queue such as BullMQ would need Redis, and could not promise either of those.

- Every API instance looks for due rows every ten seconds. They take turns to claim them, so two never split one person's email.
- An email is tried five times, ten minutes apart. It can arrive twice only if a server stops between sending it and noting that.
- A browser notification is tried once. Late is worse than never.

## Reading counts

Emails wait ten minutes, and an hour for messages. Whatever is read first is not sent. Opening the page that a
notification is about marks it as read, and what else is nearly due goes in the same email. Warnings about
someone's account go at once and on their own.

## What leaves SpotWork says little

Titles say who, what kind of thing and where. They never contain the words of a message or comment, since emails and locked
phones show them to others. Browser notifications are also encrypted for the one browser, so the services of
Google, Mozilla, Apple and Microsoft that carry them cannot read them.

The address of a push service comes from the browser. The API accepts only those four companies' services, because otherwise it
could be made to call addresses inside our own network.

## People choose, except about their own account

Each topic can be turned off for each way of being told. Warnings of a new device, a new password or changed roles
stay on in SpotWork and by email: whoever stole an account would turn them off first.

Do not disturb holds back browser notifications. It does not hold back emails, which disturb nobody.

## Only those who may still see it

Watching a task gives no lasting right to hear about it. Everyone's access is checked again each time.

## Reminders

Deadlines and missing reports are found every ten minutes. Each has a key, unique for each person, so it is given once however many
servers look. Times are Lagos times: deadlines from 8:00, missing reports from 9:00, and the day's report at 16:30.
Tasks late by three days are brought to the project's owner.
