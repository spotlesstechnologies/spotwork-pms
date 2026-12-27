import type { Schemas } from '@/shared/lib/api';

const UNIT = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month' } as const;
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });

/** "Every 2 weeks on Monday", "Every month on day 31, or the last day". */
export function describeRepeat({ frequency, every, startDate }: Pick<Schemas['RecurringTaskDto'], 'frequency' | 'every' | 'startDate'>): string {
  if (frequency === 'WEEKDAYS') return 'Every weekday';
  const often = every === 1 ? `Every ${UNIT[frequency]}` : `Every ${every} ${UNIT[frequency]}s`;
  const start = new Date(startDate);
  if (frequency === 'WEEKLY') return `${often} on ${weekday.format(start)}`;
  if (frequency === 'MONTHLY') return `${often} on day ${start.getUTCDate()}${start.getUTCDate() > 28 ? ', or the last day' : ''}`;
  return often;
}
