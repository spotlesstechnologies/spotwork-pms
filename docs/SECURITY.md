# Security

What is implemented and tested, and what is not. Tests are in
`spotwork-backend/test`.

| Control | Implementation |
|---|---|
| Passwords | Argon2id (19 MiB, 2 passes); 12+ characters; predictable ones refused |
| Account discovery | Same answer and similar work for unknown, locked and wrong; resets always answer 202 |
| Guessing | Lock for 15 minutes after 5 failures; rate limits |
| Sessions | Rotating refresh token, reuse detection, idle and absolute limits, immediate revocation |
| Tokens in the browser | Access token in memory; refresh token in an HttpOnly, SameSite=Strict cookie |
| Authorisation | At the API, by permission and scope; every route tested without a session and without permissions |
| Private conversations | Open only to the people in them. No role, the CEO and administrators included, can read or search them (ADR 0012) |
| Private events | Seen by the organiser and the people invited. No role opens them. Asking whether someone is free gives times, never what they are doing (ADR 0015) |
| Invitations | One link works at a time, once, for 7 days. Emailed, or given to an administrator who manages that person to pass on; each such link is in the audit log, without the link itself. Until it is used, whoever holds it can open the account |
| Password resets | A link works once: 30 minutes when emailed. One that an administrator passes on works for 24 hours, only for people they manage who can open nothing that they cannot open themselves, never for themselves, and never for anyone who handles HR cases: those reset by email (ADR 0034). Whoever holds it can open the account, so the person is told who made it, it is in the audit log, and using it ends every session. It also hides their older messages with HR from the account, with the notifications and files that go with them, until they give the password from before the link or reset it by email |
| Private documents | Opened only by their owner. No role opens them, and they are not in the audit log. Other documents of the library follow their company, department or project (ADR 0036) |
| Requests | Seen by those taking part and by those who run requests there; confidential kinds only by those taking part. Nobody decides on their own (ADR 0017) |
| Leave and hours | Seen by the person, their manager and HR. Colleagues see that someone is away, never why. No covert recording of any kind (ADR 0018) |
| Reviews and personal goals | Seen by the person, their line manager and HR. Administrators cannot open them. No score is worked out (ADR 0020) |
| HR cases | Open to HR only, never to the person it is about beyond what is shared with them. The CEO and administrators cannot open them. Each reading by HR is in the audit log, without a name (ADR 0034) |
| Reports and exports | Show only what the reader could open anyway. Each export is in the audit log (ADR 0021) |
| Notes and private whiteboards | Open only to their owner and those they share them with. No role opens them (ADR 0023, 0024) |
| Calls | Only the people of the conversation, and all see who is in it. Encrypted between their browsers, never through the API, never recorded. No role can listen in, and no history is kept (ADR 0030) |
| Who gives out tasks | Only a project's managers, and leaders who may manage it. The API refuses anyone else, also for themselves |
| SpotWork AI | Off until set up and turned on. Sees only what the person asking may open, and no records about people. Changes nothing without their yes. What it looks up is sent to Anthropic (ADR 0025) |
| Automations | Built by managers of a project, seen by its people. Work with the rights of whoever answers for them, checked at each run. No step touches records of people. Changes are in the audit log (ADR 0027) |
| Keys for programs | Never more than the person who made it, only named parts of the API, never private words or records of people. Stored as hashes, end after a year at most, and appear in the audit log (ADR 0026) |
| Webhooks | https to the public internet only, checked while connecting; signed; names only, never words. Set up by administrators (ADR 0026) |
| Messages from GitHub and GitLab | Read only after their signature is found right. They can add links to tasks of one project, and nothing else (ADR 0026) |
| Calendar addresses | Whoever has one can read that person's events. Replaced or stopped by the person at any time, and kept out of logs (ADR 0026) |
| Knowledge base | Readers see only what was published. Written text is a checked tree, never HTML (ADR 0022) |
| Answers to forms | Read by the owner and named readers only, whatever role others hold. Anonymous ones carry no name or time (ADR 0019) |
| Live connections | Admitted with the same session check as a request; carry ids, never content; closed the moment the session ends |
| Notifications | Never contain the words of a message or comment. Browser ones are encrypted for one browser, end with its sign-in, and go only to the known push services |
| Warnings | Someone is told, by email too, of a sign-in from a new kind of device, a changed password, a locked account and changed roles. These cannot be turned off |
| Files | Scanned by ClamAV before they are kept, refused when it cannot answer; programs refused; type found from the contents; access checked at every download; sent as downloads only. Production does not start without a scanner |
| Browser | Per-response CSP nonce, no framing, no referrer, HSTS outside development |
| Input | Strict DTOs, 256 KB JSON only, except the file upload, limited to 25 MB, parameterised queries |
| Audit | Same transaction as the change; append-only; viewing someone's employment details is recorded |
| Secrets | Environment only, validated at start, never logged; one-time tokens stored as hashes |

## In production

- The API signs in to the database as `spotwork_app`, which cannot change tables, or edit or remove audit records. `deploy/` sets this up; anywhere else, run `npm run db:grant-app-role` after each update and give the API that role.
- `/health/checks` and `/health/metrics` need `MONITOR_TOKEN`. They hold figures, never names or content.
- Downloading one's own data asks for the password again, and is in the audit log.

## Not done yet

- **Multi-factor authentication.** It was built, then removed at the owner's request on 27 December 2026.
  Sign-in is by password alone, in production too, so one stolen administrator password gives everything
  that administrator can do. Locking, rate limits, short portal sessions and the audit log reduce the risk;
  they do not replace a second step. Decide this again before real staff data goes in. Single sign-on, below, would bring one.
- **Single sign-on** (Entra ID, Google): needs application registrations. Phase 5.
- **Shared rate limits**: counters are per API instance, so the real limit grows with the number of instances. Phase 6. Account locking is already shared.
- **Breached-password check.**
- **Messages are not encrypted end to end.** Someone with access to the database itself could read them.
- **Encryption at rest and in transit** come from the hosting platform. Not configured here.
- **NDPA and GDPR**: people can download their own data, and records of signing in are deleted after 180 days. Erasing someone, and rules for the records of people who left, do not exist. Nobody has made a legal assessment.
- **Backups are not encrypted** by SpotWork and hold everything, private messages included. See [OPERATIONS.md](OPERATIONS.md).
- No independent penetration test.
