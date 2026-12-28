# 0030: Calls between two people

Accepted, December 2026.

## Straight from browser to browser

A call is between the two people of a direct conversation, by voice or with cameras and shared screens. Sound
and pictures travel directly between their browsers with WebRTC, which always encrypts them. The API rings,
keeps the state both sides agree on, and carries the introductions (offers and addresses) that the browsers
need to find each other. It never receives sound or pictures, and nothing is recorded.

This needs no media server, so it works today and costs nothing to run. *Cost:* no group calls. Each browser would have
to send its picture to every other, which fails beyond three or four people. Those still need LiveKit, a decision for the owner.

## Reaching each other

- Within one network nothing has to be set.
- Between networks, set `STUN_URLS`. Where a firewall blocks direct traffic, a TURN relay is also needed:
  `TURN_URLS` and `TURN_SECRET`. The API then gives each browser a name and password that stop working after 12 hours.
- A relay passes on encrypted traffic it cannot read.
- Browsers give out the microphone and camera only on `localhost` or an address that starts with `https`.
- The two browsers learn each other's network addresses. That is how direct calls work.

## Rules

- Whoever may write in the direct conversation may call. There is no exception for administrators, and no way to listen in.
- One call at a time for each person. Someone in another call is shown as busy, and is told afterwards who called.
- Do not disturb is respected: the caller is told, and nothing rings.
- A call rings for 40 seconds in every window the other person has open. The first to answer takes it, the rest go quiet.
  If they are not online the call ends at once and they are notified.
- Each browser says every 20 seconds that it is still there. A call whose browser has been silent for 90 seconds is ended.

## No history of who called whom

A call's row is deleted after a day, its introductions as soon as it ends. Only a missed call leaves
something, a notification to the person who missed it. The audit log records nothing of calls.
