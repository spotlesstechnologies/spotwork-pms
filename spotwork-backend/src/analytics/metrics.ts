import type { PermissionKey } from '../access/catalog.js';

export const DIMENSIONS = ['TOTAL', 'WEEK', 'MONTH', 'ORGANISATION', 'DEPARTMENT', 'PROJECT', 'PERSON'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export const UNITS = ['COUNT', 'PERCENT', 'DAYS', 'HOURS'] as const;
export type Unit = (typeof UNITS)[number];

export interface Metric {
  name: string;
  /** Exactly how it is worked out, in words that everyone who reads the figure can follow. */
  about: string;
  unit: Unit;
  /** What must be held to see it. Null for work: figures then cover the projects the reader can open anyway. */
  needs: PermissionKey | null;
  /** As things stand now, so it has no history to divide into weeks. */
  now?: true;
  /** Can be divided by project. */
  project?: true;
}

/** The only definitions of these figures. Reports, KPIs and exports all use them. */
export const METRICS = {
  TASKS_CREATED: { name: 'Tasks created', about: 'Tasks and subtasks, on the day they were created.', unit: 'COUNT', needs: null, project: true },
  TASKS_FINISHED: { name: 'Tasks finished', about: 'Tasks and subtasks now in a finished status, on the day they were finished. Cancelled ones and those opened again do not count.', unit: 'COUNT', needs: null, project: true },
  ON_TIME_RATE: { name: 'Finished on time', about: 'Of the finished tasks that had a due date, the share finished on that day or earlier.', unit: 'PERCENT', needs: null, project: true },
  DAYS_TO_FINISH: { name: 'Days to finish a task', about: 'From when a task was created until it was finished. The middle value, so that a few very old tasks do not distort it.', unit: 'DAYS', needs: null, project: true },
  OPEN_TASKS: { name: 'Open tasks', about: 'Tasks neither finished nor cancelled, as they stand now.', unit: 'COUNT', needs: null, now: true, project: true },
  OVERDUE_TASKS: { name: 'Overdue tasks', about: 'Open tasks that were due yesterday or earlier, as they stand now.', unit: 'COUNT', needs: null, now: true, project: true },
  BLOCKED_TASKS: { name: 'Blocked tasks', about: 'Open tasks in a status called Blocked, or waiting for another unfinished task, as they stand now.', unit: 'COUNT', needs: null, now: true, project: true },
  REPORTS_SENT: { name: 'Daily reports sent', about: 'Daily work reports, by the day they describe.', unit: 'COUNT', needs: 'report.review' },
  REPORT_RATE: {
    name: 'Expected daily reports sent',
    about: 'Of the reports that were expected, the share that was sent. Expected on Monday to Friday until yesterday, except on public holidays and full days of approved leave, from people who still work here and have a line manager.',
    unit: 'PERCENT',
    needs: 'report.review',
  },
  HOURS_PRESENT: { name: 'Hours at work', about: 'From clocking in to clocking out, as people recorded it themselves. Entries that were never closed do not count.', unit: 'HOURS', needs: 'workforce.manage' },
  HOURS_LOGGED: { name: 'Hours on timesheets', about: 'Time that people entered for tasks and other work, approved or not.', unit: 'HOURS', needs: 'workforce.manage', project: true },
  HOURS_APPROVED: { name: 'Approved hours', about: 'Time on timesheets, in weeks that were approved.', unit: 'HOURS', needs: 'workforce.manage', project: true },
  LEAVE_DAYS: { name: 'Days of leave', about: 'Working days of approved leave that was not called off, all counted on its first day.', unit: 'DAYS', needs: 'workforce.manage' },
  REQUESTS_DECIDED: { name: 'Requests decided', about: 'Requests approved or not approved, on the day of the last decision. Confidential kinds are left out.', unit: 'COUNT', needs: 'request.manage' },
  DAYS_TO_DECIDE: { name: 'Days to decide a request', about: 'From when a request was last sent until the last decision. The middle value. Confidential kinds are left out.', unit: 'DAYS', needs: 'request.manage' },
  PEOPLE: { name: 'People', about: 'Active accounts, by where people mainly work, as things stand now.', unit: 'COUNT', needs: 'employee.read_details', now: true },
} as const satisfies Record<string, Metric>;
export type MetricKey = keyof typeof METRICS;
export const METRIC_KEYS = Object.keys(METRICS) as MetricKey[];
export const metric = (key: MetricKey): Metric => METRICS[key];

export function dimensionsOf(key: MetricKey): Dimension[] {
  const m = metric(key);
  return DIMENSIONS.filter((d) => (d === 'WEEK' || d === 'MONTH' ? !m.now : d !== 'PROJECT' || m.project));
}

/** Suited to a target. Hours and leave are left out: being present is not the same as doing well. */
export const KPI_METRICS = ['TASKS_FINISHED', 'ON_TIME_RATE', 'DAYS_TO_FINISH', 'REPORT_RATE'] as const satisfies MetricKey[];
export type KpiMetric = (typeof KPI_METRICS)[number];
