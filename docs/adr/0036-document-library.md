# 0036: A document library, with folders and versions

Accepted, December 2026.

Files on tasks, in chats and in reports stay where they are (ADR 0014). Beside them there is now a library for documents that belong to no single task.

- **The place decides who reads.** A folder or document is in exactly one place: someone's private files, a company, a department or a project. The database enforces it. Folders give no rights of their own, so nobody has to work out who can open what.
- **Private is private.** No role opens the private files of another person, not the CEO's and not an administrator's. They are not in the audit log either, because others read that.
- **Who writes.** In a company, those with `document.manage` there. In a department, its people. In a project, its members and managers, until it is archived. Contractors and guests see only the files of their projects, and their own.
- **Versions are only added.** A new file becomes the next version, and every earlier one can still be opened. Using an earlier version again adds it as the newest, with the same contents, so nothing in between is lost. A document keeps up to 100.
- **Deleting.** Whoever added a document, or whoever looks after its place, puts it in the bin. It cannot be opened there. Whoever looks after the place can delete it for good; otherwise that happens after 30 days.
- **Only empty folders are deleted**, so nothing disappears with one unseen.
- **One at a time.** Changes to the folders and documents of one place take turns, so two people cannot move two folders into each other.

## Left out

Editing text in the browser, comments, approvals, previews, templates, favourites, and Google Drive and OneDrive. Nothing moves from one place to another, because that changes who can read it: download it and add it there. The private files of someone who leaves stay closed to everyone. Retention of them is a decision for the owner.
