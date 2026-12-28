import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import { api, apiOrigin, currentToken } from '../lib/api';

/** What the API sends: ids only, and where others point on a whiteboard. The same as LiveEvent in spotwork-backend/src/live/live.dto.ts. */
export type LiveEvent =
  | { type: 'message'; channelId: string; seq: number; threadId: string | null }
  | { type: 'changed'; channelId: string; messageId: string; threadId: string | null }
  | { type: 'read'; channelId: string }
  | { type: 'channels'; channelId: string }
  | { type: 'typing'; channelId: string; userId: string }
  | { type: 'call'; callId: string }
  | { type: 'signal'; callId: string }
  | { type: 'whiteboard'; boardId: string; seq: number }
  | { type: 'pointer'; boardId: string; userId: string; x: number; y: number }
  | { type: 'whiteboardClosed'; boardId: string }
  | { type: 'notification' }
  | { type: 'refresh' };

interface LiveState {
  /** The name of this connection, while there is one. */
  connection: string | null;
  /** Null until the first attempt is over. */
  connected: boolean | null;
  /** The newest message known of in each channel. */
  latest: Record<string, number>;
  /** Who is writing, by channel. */
  typing: Record<string, string[]>;
}
export const useLive = create<LiveState>(() => ({ connection: null, connected: null, latest: {}, typing: {} }));

const TYPING_SHOWN = 5_000;
const TYPING_EVERY = 3_000;
let socket: Socket | null = null;
let lastTyping = 0;
const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

const setTyping = (channelId: string, change: (ids: string[]) => string[]) =>
  useLive.setState((s) => ({ typing: { ...s.typing, [channelId]: change(s.typing[channelId] ?? []) } }));

function note(event: LiveEvent) {
  if (event.type === 'message') {
    const { channelId, seq } = event;
    useLive.setState((s) => ({ latest: { ...s.latest, [channelId]: Math.max(seq, s.latest[channelId] ?? 0) } }));
    setTyping(channelId, () => []);
  }
  if (event.type === 'typing') {
    const { channelId, userId } = event;
    const key = `${channelId}/${userId}`;
    clearTimeout(typingTimers.get(key));
    typingTimers.set(key, setTimeout(() => setTyping(channelId, (ids) => ids.filter((id) => id !== userId)), TYPING_SHOWN));
    setTyping(channelId, (ids) => (ids.includes(userId) ? ids : [...ids, userId]));
  }
}

export function sayTyping(channelId: string) {
  if (Date.now() - lastTyping < TYPING_EVERY) return;
  lastTyping = Date.now();
  socket?.volatile.emit('typing', channelId);
}

type BoardEvent = Extract<LiveEvent, { boardId: string }>;
const boards = new Map<string, (event: BoardEvent) => void>();
const POINTER_EVERY = 100;
let lastPointer = 0;

/** Hears of one open whiteboard, until the returned function is called. */
export function onBoard(boardId: string, hear: (event: BoardEvent) => void): () => void {
  boards.set(boardId, hear);
  return () => {
    if (boards.get(boardId) === hear) boards.delete(boardId);
  };
}
export const joinBoard = (boardId: string, connection: string) => api(`/whiteboards/${boardId}/join`, { method: 'POST', body: { connection } });
export const leaveBoard = (boardId: string) => void socket?.emit('leave', boardId);
export function sayPointer(boardId: string, x: number, y: number) {
  if (Date.now() - lastPointer < POINTER_EVERY) return;
  lastPointer = Date.now();
  socket?.volatile.emit('pointer', boardId, x, y);
}

/** Stays connected until the returned function is called, coming back by itself after a fault. */
export function connect(onEvent: (event: LiveEvent) => void): () => void {
  let stopped = false;
  let tokenRefused = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const s = io(apiOrigin(), {
    path: '/api/v1/live',
    // A plain WebSocket may reach any API instance; the fallback would need them all to share its state.
    transports: ['websocket'],
    auth: (give) => {
      currentToken(tokenRefused).then(
        (token) => give({ token }),
        () => give({}),
      );
    },
  });
  socket = s;
  /** The library retries network faults, but not a refusal or a disconnection by the server. */
  const later = () => {
    if (stopped || s.active) return;
    clearTimeout(timer);
    timer = setTimeout(() => s.connect(), Math.min(30_000, 500 * 2 ** tries++) * (0.5 + Math.random()));
  };
  s.on('connect', () => {
    tries = 0;
    tokenRefused = false;
    useLive.setState({ connected: true, connection: s.id ?? null });
    // Anything may have happened before this moment.
    onEvent({ type: 'refresh' });
  });
  s.on('disconnect', () => {
    if (!stopped) useLive.setState({ connected: false, connection: null, typing: {} });
    later();
  });
  s.on('connect_error', () => {
    useLive.setState({ connected: false });
    if (!s.active) tokenRefused = true;
    later();
  });
  s.on('event', (event: LiveEvent) => {
    note(event);
    if ('boardId' in event) boards.get(event.boardId)?.(event);
    onEvent(event);
  });
  return () => {
    stopped = true;
    clearTimeout(timer);
    s.disconnect();
    socket = null;
    useLive.setState({ connected: null, connection: null, latest: {}, typing: {} });
  };
}
