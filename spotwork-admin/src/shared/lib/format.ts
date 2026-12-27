const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
const withWeekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
export const formatDay = (iso: string) => withWeekday.format(new Date(iso));
/** The company's calendar date, such as 2027-01-31. The API uses the same one. */
export const companyToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
export const shiftDay = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
/** Today, or the Friday before when today is a weekend. */
export function latestWorkingDay(day = companyToday()): string {
  const weekday = new Date(day).getUTCDay();
  return weekday === 6 ? shiftDay(day, -1) : weekday === 0 ? shiftDay(day, -2) : day;
}
/** For calendar dates such as a start date, which have no time zone. */
export const formatDate = (iso: string) => dateOnly.format(new Date(iso));
const ago = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });
/** How long ago, such as "5 minutes ago" or "yesterday". The date itself after a week. */
export function sinceThen(iso: string, now = Date.now()): string {
  const minutes = Math.round((Date.parse(iso) - now) / 60_000);
  if (minutes > -1) return 'just now';
  if (minutes > -60) return ago.format(minutes, 'minute');
  if (minutes > -24 * 60) return ago.format(Math.round(minutes / 60), 'hour');
  return minutes > -7 * 24 * 60 ? ago.format(Math.round(minutes / 1440), 'day') : formatDate(iso);
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
export const formatSize = (bytes: number) =>
  bytes < 1000 ? plural(bytes, 'byte') : bytes < 1_000_000 ? `${Math.round(bytes / 1024)} KB` : `${Number((bytes / 1024 / 1024).toFixed(1))} MB`;
/** Minutes and seconds, such as 1:05. */
export const formatLength = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim();

/** Whole amounts without ".00", so that large figures stay readable. */
export const formatMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', trailingZeroDisplay: 'stripIfInteger' }).format(amount);

export const LABELS: Record<string, string> = {
  INVITED: 'Invited',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  DEACTIVATED: 'Deactivated',
  FULL_TIME: 'Full time',
  PART_TIME: 'Part time',
  CONTRACT: 'Contract',
  INTERN: 'Intern',
  GUEST: 'Guest',
  ONSITE: 'On site',
  HYBRID: 'Hybrid',
  REMOTE: 'Remote',
  PARENT: 'Parent company',
  SUBSIDIARY: 'Subsidiary',
  BRAND: 'Brand',
  WORKSPACE: 'Workspace',
  ADMIN: 'Admin portal',
  PLANNING: 'Planning',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  ON_TRACK: 'On track',
  AT_RISK: 'At risk',
  OFF_TRACK: 'Off track',
  MANAGER: 'Manager',
  MEMBER: 'Member',
  VIEWER: 'Viewer',
  TASK: 'Task',
  STORY: 'Story',
  BUG: 'Bug',
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
  SUBMITTED: 'Waiting for review',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
  OPEN: 'Open',
  HAPPENED: 'Happened',
  CLOSED: 'Closed',
  NGN: 'Naira (NGN)',
  USD: 'US dollar (USD)',
  GBP: 'Pound sterling (GBP)',
  EUR: 'Euro (EUR)',
  PEOPLE: 'People',
  SERVICES: 'Services',
  SOFTWARE: 'Software',
  EQUIPMENT: 'Equipment',
  MARKETING: 'Marketing',
  TRAVEL: 'Travel',
  OTHER: 'Other',
};
export const label = (value: string) => LABELS[value] ?? value;

/** "Chrome on Windows" is what people recognise; the raw string is not. */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const browser =
    [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']].find(
      ([token]) => userAgent.includes(token!),
    )?.[1] ?? 'Unknown browser';
  const system = [['Windows', 'Windows'], ['Android', 'Android'], ['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Mac OS', 'macOS'], ['Linux', 'Linux']].find(
    ([token]) => userAgent.includes(token!),
  )?.[1];
  return system ? `${browser} on ${system}` : browser;
}
