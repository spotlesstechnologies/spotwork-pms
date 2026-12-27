# Security

What is implemented and tested in Phase 1, and what is not. Tests are in
`spotwork-backend/test`.

| Control | Implementation |
|---|---|
| Passwords | Argon2id (19 MiB, 2 passes); 12+ characters; predictable ones refused |
| Account discovery | Same answer and similar work for unknown, locked and wrong; resets always answer 202 |
| Guessing | Lock for 15 minutes after 5 failures, codes included; rate limits |
| MFA | TOTP, secrets encrypted with AES-256-GCM, codes single use, hashed recovery codes |
| Sessions | Rotating refresh token, reuse detection, idle and absolute limits, immediate revocation |
| Tokens in the browser | Access token in memory; refresh token in an HttpOnly, SameSite=Strict cookie |
| Authorisation | At the API, by permission and scope; every route tested without a session and without permissions |
| Browser | Per-response CSP nonce, no framing, no referrer, HSTS outside development |
| Input | Strict DTOs, 256 KB JSON only, parameterised queries |
| Audit | Same transaction as the change; append-only; viewing someone's employment details is recorded |
| Secrets | Environment only, validated at start, never logged; one-time tokens stored as hashes |

## Not done yet

- **Single sign-on** (Entra ID, Google): needs application registrations. Phase 5.
- **Shared rate limits**: counters are per API instance until Redis arrives in Phase 3. Account locking is already shared.
- **Breached-password check** and automatic cleanup of old sessions and sign-in attempts. Phase 6.
- **Database role separation**: production must run the API as a role that does not own the tables; otherwise it could drop the audit trigger. Phase 6.
- **Encryption at rest and in transit** come from the hosting platform. Not configured here.
- **NDPA and GDPR**: data export, erasure and retention tools do not exist. Nobody has made a legal assessment.
- No independent penetration test.

## Losing an authenticator

Use a recovery code. If those are gone too, there is deliberately no self-service way
back in. An administrator MFA reset with identity checks is in the Phase 2 backlog; until then it
takes a database operator.
