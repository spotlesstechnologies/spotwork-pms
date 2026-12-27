# 3. Short access tokens with a session check

**Decision.** A 10-minute signed token in memory, plus a rotating refresh cookie. The API still loads the session on every request.

**Why.** Suspending someone must work immediately, not when a token expires. One indexed read per request is a fair price.

**Consequence.** The token alone proves nothing after sign-out. If the read becomes a bottleneck, cache sessions in Redis and invalidate on revocation.
