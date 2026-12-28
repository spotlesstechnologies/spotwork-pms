import type { Schemas } from '@/shared/lib/api';
import { pieces } from '@/shared/work/mention';

type Message = Schemas['MessageDto'];
type Person = Schemas['PersonRefDto'];

/** Adds new messages and replaces ones already there, in order. */
export function merge(known: Message[], incoming: Message[]): Message[] {
  const all = new Map(known.map((m) => [m.id, m]));
  for (const m of incoming) all.set(m.id, m);
  return [...all.values()].sort((a, b) => a.seq - b.seq);
}

export type Part = { kind: 'text' | 'mention' | 'link'; text: string };

/** Splits a message so that names stand out and addresses can be opened. Only http and https become links. */
export function parts(text: string, people: Person[]): Part[] {
  return pieces(text, people).flatMap((p): Part[] => {
    if (p.mention) return [{ kind: 'mention', text: p.text }];
    return p.text
      .split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/)
      .filter(Boolean)
      .map((t) => ({ kind: /^https?:\/\/./.test(t) && URL.canParse(t) ? 'link' : 'text', text: t }));
  });
}

const GROUP_WITHIN = 5 * 60_000;
export const dayOf = (iso: string) => new Date(iso).toDateString();

/** Whether a message continues the one above it, so that the name need not be repeated. */
export const continues = (above: Message | undefined, m: Message) =>
  Boolean(
    above &&
      above.author &&
      above.author.id === m.author?.id &&
      !above.deleted &&
      !m.forwarded &&
      dayOf(above.createdAt) === dayOf(m.createdAt) &&
      Date.parse(m.createdAt) - Date.parse(above.createdAt) < GROUP_WITHIN,
  );

const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const withYear = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
export function dayLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return (date.getFullYear() === now.getFullYear() ? longDay : withYear).format(date);
}

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
export const timeOf = (iso: string) => clock.format(new Date(iso));

/** "Amara", "Amara and Seun", "Amara, Seun and 3 others". */
export function nameList(names: string[]): string {
  if (names.length <= 2) return names.join(' and ');
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
}
