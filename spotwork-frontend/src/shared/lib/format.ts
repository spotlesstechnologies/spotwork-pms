const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
/** For calendar dates such as a start date, which have no time zone. */
export const formatDate = (iso: string) => dateOnly.format(new Date(iso));
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim();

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
