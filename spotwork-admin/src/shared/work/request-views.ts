/** Also used by the page, on the server. */
export const REQUEST_VIEWS = ['waiting', 'mine', 'decided', 'all'] as const;
export type RequestsView = (typeof REQUEST_VIEWS)[number];
