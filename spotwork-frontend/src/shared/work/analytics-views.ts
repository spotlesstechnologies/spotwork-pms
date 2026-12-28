/** Also used by the pages, on the server. */
export const ANALYTICS_VIEWS = ['overview', 'build', 'forecast'] as const;
export type AnalyticsView = (typeof ANALYTICS_VIEWS)[number];
