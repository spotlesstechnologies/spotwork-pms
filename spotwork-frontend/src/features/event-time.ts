import type { Schemas } from '@/shared/lib/api';
import { formatDay, shiftDay } from '@/shared/lib/format';

/** Events follow the company's clock. Lagos has no daylight saving time, so its offset never changes. */
const ZONE = 'Africa/Lagos';
const day = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });

export const dayThere = (at: string | Date) => day.format(new Date(at));
export const clockThere = (at: string | Date) => clock.format(new Date(at));
export const fromThere = (date: string, time: string) => new Date(`${date}T${time}:00+01:00`).toISOString();
/** Whether the reader's own clock shows something else. */
export const elsewhere = (now = new Date()) => now.getTimezoneOffset() !== -60;

type Times = Pick<Schemas['EventDto'], 'start' | 'end' | 'allDay'>;
/** The end is the moment after, so a whole day ends at the next midnight. */
const lastDay = (e: Times) => dayThere(new Date(Date.parse(e.end) - 1));

export function daysOf(e: Times): string[] {
  const days = [dayThere(e.start)];
  while (days.at(-1)! < lastDay(e)) days.push(shiftDay(days.at(-1)!, 1));
  return days;
}

/** "Monday 1 March, 10:00 to 11:00". */
export function whenOf(e: Times): string {
  const [first, last] = [dayThere(e.start), lastDay(e)];
  if (e.allDay) return first === last ? `${formatDay(first)}, all day` : `${formatDay(first)} to ${formatDay(last)}`;
  if (first === last) return `${formatDay(first)}, ${clockThere(e.start)} to ${clockThere(e.end)}`;
  return `${formatDay(first)}, ${clockThere(e.start)} to ${formatDay(dayThere(e.end))}, ${clockThere(e.end)}`;
}
