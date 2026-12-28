# 0026: Integrations

Accepted, December 2026.

## Connected means that something arrived

The page Integrations says "Connected" only once a message was really delivered or received, or a key or calendar address was really used. Until then it says
"Configuration required". What is not built says "Unavailable", with what stands in the way.

## Webhooks

- Database triggers on the history of tasks, project updates and requests write to `WorkEvent`. No way of changing a task can be missed, and nothing is sent for a change that was undone.
- A worker turns these into deliveries. An advisory lock keeps several servers from doing it twice. A delivery is tried at once, then after 1, 5, 30 and 120 minutes. After ten given up in a row the webhook is switched
  off and whoever made it is told. The receiver may get one twice and can tell by its id.
- A webhook carries names of tasks, projects and people. It never carries descriptions, comments or anything about requests. Only those who hold `integration.manage` for the whole company set one up.
- The address must be https and on the public internet. That is checked when connecting, not only when typing, so a name cannot lead into SpotWork's own network. Redirects are not followed.
- Each message is signed: `X-SpotWork-Signature: t=<seconds>,v1=<HMAC SHA-256 of "<seconds>.<body>">`. The receiver should refuse old times.

## Repositories

GitHub and GitLab tell SpotWork of commits and pull requests. SpotWork holds no key to a repository and cannot read code. A commit shows on the tasks it names, such as EAT-4, and only on tasks of the
project that connected the repository. It never changes the status of a task: what a commit means is for people to say.

## Secrets of webhooks and repositories

They are worked out from the server's `JWT_SECRET`, the id and a version, and are not stored. A copy of the database does not give them away. **Changing `JWT_SECRET` changes them all**, and they must then be entered
again on the other side. Looking at one is in the audit log.

## Keys for programs

- A key works as the person who made it, with the rights they have at that moment. It ends with them, after a year at most, or when an administrator ends it. Only its hash is stored.
- It opens projects, tasks, knowledge, the calendar and the structure of the company, from a list of what is allowed. New modules are closed until added. Chat, notes, SpotWork AI, people's records, requests and accounts stay closed.
- The person is told when a key is made. The audit log names the key beside the person.

## Calendars

Each person can make a secret address that Google Calendar, Outlook and Apple Calendar can follow. It goes one way. Whoever has the address can read that person's events, so it can be replaced at any time. It is kept out of the log of the API.

Reading and writing calendars and files at Google and Microsoft needs app registrations in the company's own accounts, which the owner has to make first.
