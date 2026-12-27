# 6. Redis waits for Phase 3

**Replaced by 0012 in December 2026.** Live updates travel through PostgreSQL, so Redis is still not used.

**Decision.** Phase 1 runs without Redis or BullMQ.

**Why.** Nothing needs them yet: account locks and sessions live in PostgreSQL, and mail is sent directly. Real-time messaging in Phase 3 is the first true need.

**Consequence.** Rate-limit counters are per instance, so the real limit is multiplied by the number of API instances until then.
