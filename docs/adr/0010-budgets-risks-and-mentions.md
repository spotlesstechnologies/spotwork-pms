# 0010: Who sees budgets, risks and mentions

Accepted, December 2026.

## Budgets

Only people who manage a project can read its budget and costs. Members get a refusal from the API, and
the project itself never says that a budget exists. Costs often reveal what someone is paid or charges.

A project has one budget in one currency (NGN, USD, GBP or EUR). The currency is fixed once a cost is
recorded, because SpotWork holds no exchange rates. For the same reason there is no company total on the
dashboards: adding naira to dollars would be wrong. Amounts are decimals in the database and are added there.

## Risks

Anyone who works on a project can raise and update its risks, since they see trouble first. Only managers
delete them. Likelihood and impact are each low, medium or high; multiplied, they give the level. The score is
stored so that lists can sort and filter by it, and `risk-rules.ts` is the only place that works it out.

## Mentions

A comment is plain text. The people it names are stored beside it, so a later change of name breaks the
highlight but not the mention. Only members of the project can be named, because nobody else can open the task.
Someone who leaves the project stops seeing the comments that named them.

*Cost:* two members with exactly the same name are both mentioned.
