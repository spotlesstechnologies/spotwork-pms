# 0017: Requests and approvals

Accepted, December 2026.

## One engine for everything that needs a yes

Purchases, leave, corrected hours, timesheets and forms all become a `WorkRequest`. Each of those modules keeps its own
records and passes a function that runs inside the approval itself, so an approved request cannot be without its effect.

## Who decides

A kind of request lists its stages. Each is given to the line manager, the head of the department or a named person. Where nobody
set up a kind for leave, attendance or timesheets, the line manager decides alone.

Nobody decides on their own request. A stage that would fall to the person asking goes to their manager instead, and an
approver whose account is closed is skipped. The database refuses a request whose approver is its sender. Someone without a manager,
as the CEO usually is, cannot send a request that needs one, and is told so.

## Nothing is decided unread

A request has a version that goes up with each change. A decision names the version that was read, and one about an older version is refused.
Changes to one request take turns, so two answers at the same moment count once.

## When an approver does not answer

After three days whoever asked may pass it to the approver's own manager. People may name a colleague who decides
for them between two dates; the history then names both. Whoever holds `request.manage` can give a request to someone else, never their own.

## Who sees it

Those taking part, and holders of `request.manage` where the person mainly works. A confidential kind is seen only by those taking part, and requests without a kind, such as leave, are HR's to see, not the administrators'.
Notifications give the kind of request, never its title, because emails and phones show them outside SpotWork.
