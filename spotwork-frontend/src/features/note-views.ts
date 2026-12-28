export const NOTE_VIEWS = ['mine', 'shared', 'bookmarks', 'bin'] as const;
export type NotesView = (typeof NOTE_VIEWS)[number];
export const BOARD_VIEWS = ['mine', 'shared', 'bin'] as const;
export type BoardsView = (typeof BOARD_VIEWS)[number];
