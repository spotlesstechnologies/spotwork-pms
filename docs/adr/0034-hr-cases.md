# 0034: HR cases

Accepted, December 2026.

Confidential records of HR about one person: a complaint, conduct, health, support at work, pay.

- **Only HR.** The permission `hr_case.manage` is in the role Human Resources Manager and in no other. The CEO, administrators, operations and line managers cannot open cases, or learn that one exists. Someone who should see them needs that role, and granting it is in the audit log.
- **Never about oneself.** People in HR cannot open a case about themselves, or see that there is one.
- **Kept to named people.** A case can be limited to those who handle it. When none of them can open it any more, because they left HR or someone moved to another company, everyone in HR who looks after the person can, so that it is not lost.
- **A letter to one person stays with that person.** What someone wrote to a single reader does not open to the rest of HR, because it may be about one of them. When that reader can no longer open it, its author is told and chooses again. Only when the author's account is closed as well does it open to everyone in HR who looked after them, who are then told. Otherwise it could never be dealt with, closed or deleted. The owner decided this on 28 December 2026, knowing that one of those people may be the one it is about. The form says so before anything is sent. A suspended author can come back and choose, so suspending opens nothing.
- **No way in through a password.** Nobody can make a password reset link for someone who handles HR cases, not the CEO, an administrator or a colleague in HR: whoever holds such a link signs in as that person. A link made before someone is given a role ends with it. The owner decided this on 28 December 2026. The price: people in HR reset their password by email only, so SpotWork needs a mail account for them.
- **The person's side.** Anyone can write to HR, to all of it or to one person. They read what they wrote and what HR shared. HR's title, kind, notes and outcome stay with HR, unless the person raised the case and wrote the title.
- **Quiet elsewhere.** Notifications name neither the person nor the matter. The files are not in the list of documents. SpotWork AI, search, reports and automations do not reach cases.
- **Audit log.** It keeps that someone in HR opened, read, changed, closed or deleted a case, with its number and no name or text. What people do in their own case is not in it, because others read that log.
- **Keeping and deleting.** Whoever closes a case says until when it is kept. After that day HR can delete it for good, with its files. Nothing is deleted by itself, and nothing earlier.

SpotWork decides nothing. A case has no score, no steps and no automatic outcome.

## To settle before real use

- How long each kind is kept. The six years offered are only a starting point, not legal advice.
- What to hand over when someone asks for their data. The download in Settings has what they wrote and what was shared, and does not mention HR's own notes.
- Whoever runs the database and its backups can technically read cases. They are not encrypted separately. A deleted case stays in older backups until those are deleted.

## Left out

Entries cannot be changed or taken back. There are no reminders for cases, no letters from a template and no witnesses with access of their own.
