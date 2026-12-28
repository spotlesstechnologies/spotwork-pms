# 0030: Calls

Accepted, December 2026.

## Straight from browser to browser

A call belongs to a conversation: two people, a group, or a channel. Sound and pictures travel directly between
the browsers with WebRTC, which always encrypts them. The API rings, keeps the state all agree on, and carries
the introductions (offers and addresses) that the browsers need to find each other. It never receives sound or
pictures, and nothing is recorded.

This needs no media server, so it works today and costs nothing to run.

## Eight people at once

In a group every browser is connected to every other, so each person more costs all the others. Eight may take
part, and cameras send a smaller picture than between two. With many cameras on a slow connection it will not be smooth;
turning some off helps. Larger meetings need a media server such as LiveKit, a decision for the owner. The rules below would stay.

## Reaching each other

- Within one network nothing has to be set.
- Between networks, set `STUN_URLS`. Where a firewall blocks direct traffic, a TURN relay is also needed:
  `TURN_URLS` and `TURN_SECRET`. The API then gives each browser a name and password that stop working after 12 hours.
- A relay passes on encrypted traffic it cannot read.
- Browsers give out the microphone and camera only on `localhost` or an address that starts with `https`.
- The browsers in a call learn each other's network addresses. That is how direct calls work.

## Rules

- Whoever may write in a conversation may call it, so only its managers call an announcement channel. Everyone in it may join.
  There is no exception for administrators, and no way to listen in: everyone sees who is in the call.
- A group call rings for everyone who is online, free, and may be disturbed. The others are told that they missed it, and can still join.
- One call at a time for each person, and one for each group. Calling a group that is already talking joins it.
- Between two people, do not disturb is said to the caller, and someone in another call is shown as busy.
- It rings for 40 seconds in every window someone has open. The first to answer takes it, the rest go quiet.
- Each browser says every 20 seconds that it is still there. One that has been silent for 90 seconds is taken out.
- A call ends when one person is left. Someone taken out of a channel is out of its call within 90 seconds.

## Each window has a seat

Taking part gives a browser window a random seat, a new one each time. Introductions go from seat to seat, so nothing meant for an earlier
visit is mistaken for this one. Of two browsers the one with the lower seat begins, which both can work out without asking.

## Sound has its own player

A player given a sound and a picture together keeps quiet until the first picture. In an audio call none comes. So sound and
pictures are always played apart.

## No history of who called whom

A call's rows are deleted after a day, introductions as soon as someone leaves. Only a missed call leaves
something, a notification to the person who missed it. The audit log records nothing of calls.
