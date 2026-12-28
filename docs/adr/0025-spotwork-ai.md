# 0025: SpotWork AI

Accepted, December 2026.

## What leaves SpotWork

SpotWork AI uses Claude, a service of Anthropic. What a person asks, and the records looked up to answer it, are sent there. That can include messages from
conversations the person takes part in, and their own notes. The model it uses requires Anthropic to keep requests for 30 days.

So it is off until two people act: someone with access to the server sets `ANTHROPIC_API_KEY`, and an administrator of the whole group turns it on. The company should agree to this, and
tell its staff, before that.

## It sees what the person sees

The assistant has no access of its own. Every look-up goes through the same services as the screens, as the person asking. It has no tool for leave, attendance, reviews,
feedback, requests or answers to forms, even where the person could open them.

Text written by others is treated as information, never as instructions. Should that fail, the damage is limited: it can only read what the person can read, and can change nothing.

## It suggests, people decide

It can suggest tasks, a risk, a comment or a note. A suggestion is stored apart and changes nothing. When the person accepts, the usual service makes it, with that person's rights,
and once only. They may leave parts out.

It is told not to rate, rank or compare people, or advise on hiring, discipline or pay. It is given no records made for that. SpotWork never acts on what it says about a person.

## Conversations

A conversation belongs to one person. No role opens those of others. It is deleted 90 days after the last question. Administrators see how much is used, never what was asked.

## Cost

Each person has a daily number of questions, 40 unless an administrator changes it. A question takes at most twelve rounds of looking things up. The unchanging part of a conversation is reused
by the service, which makes long ones cheaper. When a conversation grows too long, a new one is asked for.

## Why the API and not a hosted agent

The look-ups must run inside SpotWork with the rights of the person asking, so SpotWork runs the exchange itself. One file, `src/ai/ai-client.ts`, speaks to Anthropic.
