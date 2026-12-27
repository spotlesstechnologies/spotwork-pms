# 0008: Who reads a daily report

Accepted, December 2026.

A report can be read and reviewed by its author's line manager, who needs no role for it, and by
holders of `report.review` over the place where the author **mainly** works. Someone who helps out
in a second company is not reported on there.

- CEO, Head of Operations and department heads hold `report.review`. The super administrator does
  not: running the platform is no reason to read what staff write about their work. HR does not either.
- Like project permissions, it is left out when comparing rank (ADR 0007), so HR and administrators can
  still manage and appoint department heads.
- Tasks are added by the API from the author's assignments, and the author can leave any out. The line
  manager sees every task listed. Other readers see only those in projects open to them, and how many
  are hidden.
- A review names the version that was read. If the author has sent a newer one, it is refused.
- Approval closes a report. Nobody reviews their own, whatever their role.

*Cost:* the CEO's own report has no reviewer, so none is expected. A missing report says only that it
was not sent. It must not be used by itself to judge performance.
