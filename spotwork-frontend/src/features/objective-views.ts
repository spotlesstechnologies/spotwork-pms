/** Also used by the pages, on the server. */
export const GOAL_VIEWS = ['mine', 'company', 'people', 'reviews', 'feedback'] as const;
export type GoalsView = (typeof GOAL_VIEWS)[number];
