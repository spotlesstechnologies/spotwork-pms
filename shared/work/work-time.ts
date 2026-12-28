import { shiftDay } from '../lib/format';

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });
/** The company's time of day, such as 08:05. */
export const formatTime = (iso: string) => clock.format(new Date(iso));
/** Such as "7 h 30 min". */
export function formatMinutes(minutes: number): string {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return h && m ? `${h} h ${m} min` : h || !m ? `${h} h` : `${m} min`;
}
/** Such as "1 day" and "2.5 days". */
export const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** For a time input: 480 is 08:00. The end of the day is written 23:59, the last time the input knows. */
export const toClock = (minute: number) => {
  const m = Math.min(minute, 1439);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const fromClock = (time: string) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
};

const written = (minute: number) => toClock(minute % 1440);
/** Such as "22:00 to 06:00, next day". Midnight itself still belongs to the day. */
export const shiftHours = (s: { startMinute: number; endMinute: number }) => `${written(s.startMinute)} to ${written(s.endMinute)}${s.endMinute > 1440 ? ', next day' : ''}`;

type Shift = { day: string; startMinute: number; endMinute: number };
/** The instant of a minute of the company's day. Lagos is always an hour ahead of UTC. */
const instant = (day: string, minute: number) => Date.parse(day) + (minute - 60) * 60_000;
export const shiftStarts = (s: Shift) => instant(s.day, s.startMinute);
export const shiftEnds = (s: Shift) => instant(s.day, s.endMinute);

/** The Monday of its week; the day itself when steps are single days. */
export const weekOf = (day: string, by: 1 | 7 = 7) => (by === 1 ? day : shiftDay(day, -((new Date(day).getUTCDay() + 6) % 7)));

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
/** The days of a schedule, the week beginning on Monday. "Monday to Friday" when they follow each other. */
export function dayNames(numbers: number[]): string {
  const order = [...numbers].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const inRow = order.every((d, i) => i === 0 || (d + 6) % 7 === ((order[i - 1]! + 6) % 7) + 1);
  if (inRow && order.length > 2) return `${WEEKDAYS[order[0]!]} to ${WEEKDAYS[order.at(-1)!]}`;
  return order.map((d) => WEEKDAYS[d]).join(', ');
}
