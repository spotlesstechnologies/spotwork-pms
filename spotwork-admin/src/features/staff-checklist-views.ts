/** Also used by the page, on the server. */
export const CHECKLIST_VIEWS = ['open', 'finished', 'steps'] as const;
export type ChecklistView = (typeof CHECKLIST_VIEWS)[number];
