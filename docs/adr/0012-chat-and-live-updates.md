# 0012: Chat and live updates

Accepted, December 2026. Replaces 0006 on Redis.

## Live events say that something changed, never what

A browser holds one Socket.IO connection to the API. Events carry ids only. The browser then asks the API,
which checks again what that person may see. So a mistake in who is told can reveal that a channel exists,
but never a word written in it.

*Cost:* one more request for each message received.

## PostgreSQL carries events between API instances

Events are sent with `pg_notify` inside the transaction that makes the change. They leave when it commits
and never when it is rolled back, which a separate queue such as Redis cannot promise. Every instance
listens, and passes events on to the browsers connected to it.

- Browsers use WebSocket only, so any instance can serve them and no sticky sessions are needed.
- Events can be lost, for example while a connection is down. Nothing depends on them: a browser asks for
  everything on screen each time it connects, and messages are numbered.
- Listening needs a direct connection to PostgreSQL. A pooler in transaction mode, such as PgBouncer, does not pass notices on.
- PostgreSQL handles notices one commit at a time. That is ample for a few thousand staff, but it has not been load tested.
  Beyond that, only `LiveService.tell` and `listen` would need to change to use Redis.

## A channel's row is locked for each message

Messages are numbered 1, 2, 3 in each channel under that lock, and the people to tell are read under it too.
Removing someone takes the same lock, so nothing sent afterwards reaches them. A browser catches up by asking
for everything after the last number it has.

The sender chooses a random id for each message. Sending it again, after a lost answer for example, returns the first copy.

## Nobody can open other people's conversations

| | Who can read it |
|---|---|
| Direct and group messages | The people in them. They cannot be added to later |
| Private channel | The people in it |
| Project channel | The people of the project, kept the same automatically |
| Public channel | Staff of the company or department it belongs to |
| Announcements | The same, and everyone is in them |

There is no exception for administrators or the CEO: those roles cannot open a private channel, nor search it. The
API has no route for it. Someone with access to the database itself could still read messages, because they are not encrypted end to end.
If the company ever needs to examine conversations, for a legal case for example, that needs its own process,
decided by people and recorded, not a permission added quietly.

Only administrators, those with `admin.access` for the place, create channels and add people to them. They still have to
belong to a private channel before they can add anyone to it. Managers of a channel rename it, archive it, take people out
and choose who runs it with them. Staff still join public channels by themselves, and people of a project join its channel with it.

`channel.manage` lets someone manage public channels and, with `admin.access`, create announcements and company-wide ones.

Contractors and guests cannot see the company around them, so public channels are not open to them either. They are
in the channels they are added to. A company-wide channel shows its full number of people, but lists only its managers
and those the reader can already find in the directory.

The audit log records who created a channel, changed it, added or removed someone, or deleted another person's
message. It never records what was written.

## Being online is not kept

A row exists for as long as a browser is connected, and is deleted afterwards. There is no history, and no report
or permission reads it, so it cannot become a measure of anyone's work.

## Deleting erases

A deleted message loses its text, reactions and mentions. An empty place stays, so that replies still make sense.
