/** Also used by the pages, on the server. */
export const LEAVE_VIEWS = ['mine', 'away', 'people'] as const;
export type LeaveView = (typeof LEAVE_VIEWS)[number];
export const TIME_VIEWS = ['attendance', 'timesheet', 'people', 'sheets'] as const;
export type TimeView = (typeof TIME_VIEWS)[number];
