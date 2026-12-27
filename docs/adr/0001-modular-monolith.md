# 1. Modular monolith

**Decision.** One NestJS application with strict module boundaries.

**Why.** Organisation, people and permission rules touch every request, and need one transaction
with the audit record. Splitting them now would add network failure and eventual consistency with no benefit at this size.

**Consequence.** Meetings media (LiveKit) and background workers will be separate processes from the start, since they scale differently.
