/** Also used by the page, on the server. */
export const WORKFORCE_VIEWS = ['leave', 'attendance', 'timesheets', 'setup'] as const;
export type WorkforceView = (typeof WORKFORCE_VIEWS)[number];
