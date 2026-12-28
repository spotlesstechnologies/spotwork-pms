import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { api, ApiError, type Schemas } from '../lib/api';
import { catchUpCalls, heardOfCall, heardSignal } from './calls';
import { merge } from './chat-text';
import { type LiveEvent, useLive } from './live';

export type Channel = Schemas['ChannelDto'];
export type Conversation = Schemas['ConversationDto'];
export type Message = Schemas['MessageDto'];
type MessageList = Schemas['MessageListDto'];

const PAGE = 50;
const at = (channelId: string, rest = '') => `/chat/channels/${channelId}${rest}`;
const keys = {
  list: ['chat', 'list'] as const,
  channel: (id: string) => ['chat', 'channel', id] as const,
  messages: (id: string) => ['chat', 'messages', id] as const,
  thread: (id: string, threadId: string) => ['chat', 'thread', id, threadId] as const,
  message: (id: string, messageId: string) => ['chat', 'message', id, messageId] as const,
  pinned: (id: string) => ['chat', 'pinned', id] as const,
};

/** Checked again now and then, because nobody is told when someone comes or goes. */
export const useConversations = () =>
  useQuery({ queryKey: keys.list, queryFn: () => api<Schemas['ConversationListDto']>('/chat/channels'), refetchInterval: 60_000 });

export const useChannel = (id: string) => useQuery({ queryKey: keys.channel(id), queryFn: () => api<Channel>(at(id)), refetchInterval: 60_000 });

/** Everything after a place, however many pages that takes. */
async function loadAfter(channelId: string, after: number, threadId?: string): Promise<Message[]> {
  const items: Message[] = [];
  for (let from = after; ; from = items.at(-1)!.seq) {
    const page = await api<MessageList>(at(channelId, '/messages'), { query: { after: from, threadId, limit: 100 } });
    items.push(...page.items);
    if (!page.more || !page.items.length) return items;
  }
}

/** The newest messages. Loading again fetches everything on screen, so edits made meanwhile show too. */
export function useMessages(channelId: string) {
  const queries = useQueryClient();
  return useQuery({
    queryKey: keys.messages(channelId),
    queryFn: async (): Promise<MessageList> => {
      const known = queries.getQueryData<MessageList>(keys.messages(channelId));
      const first = known?.items[0];
      const page = first ? null : await api<MessageList>(at(channelId, '/messages'), { query: { limit: PAGE } });
      let items = page ? page.items : await loadAfter(channelId, first!.seq - 1);
      // Whatever was heard of or added while this was loading.
      for (let heard = 0; (useLive.getState().latest[channelId] ?? 0) > Math.max(heard, items.at(-1)?.seq ?? 0); ) {
        heard = useLive.getState().latest[channelId]!;
        items = merge(items, await loadAfter(channelId, items.at(-1)?.seq ?? 0));
      }
      const now = queries.getQueryData<MessageList>(keys.messages(channelId));
      return { more: now?.more ?? page?.more ?? false, items: now ? merge(now.items, items) : items };
    },
    // Live updates keep it right; coming back after a fault loads it again.
    staleTime: Infinity,
  });
}

export const useThread = (channelId: string, threadId: string) =>
  useQuery({ queryKey: keys.thread(channelId, threadId), queryFn: () => loadAfter(channelId, 0, threadId), staleTime: Infinity });

export const useMessage = (channelId: string, id: string) =>
  useQuery({ queryKey: keys.message(channelId, id), queryFn: () => api<Message>(at(channelId, `/messages/${id}`)) });

export const usePinned = (channelId: string, enabled: boolean) =>
  useQuery({ queryKey: keys.pinned(channelId), queryFn: () => api<MessageList>(at(channelId, '/messages'), { query: { pinned: true, limit: 100 } }), enabled });

const setMessages = (queries: QueryClient, channelId: string, change: (m: MessageList) => MessageList) =>
  queries.setQueryData<MessageList>(keys.messages(channelId), (old) => old && change(old));

export async function loadOlder(queries: QueryClient, channelId: string) {
  const first = queries.getQueryData<MessageList>(keys.messages(channelId))?.items[0];
  if (!first) return;
  const page = await api<MessageList>(at(channelId, '/messages'), { query: { before: first.seq, limit: PAGE } });
  setMessages(queries, channelId, (old) => ({ items: merge(old.items, page.items), more: page.more }));
}

/** Makes sure a message further back is on screen, with a little of what came before it. */
export async function loadBackTo(queries: QueryClient, channelId: string, seq: number) {
  const first = queries.getQueryData<MessageList>(keys.messages(channelId))?.items[0];
  if (!first || first.seq <= seq) return;
  const items = await loadAfter(channelId, Math.max(0, seq - 11));
  setMessages(queries, channelId, (old) => ({ items: merge(old.items, items), more: (items[0]?.seq ?? 1) > 1 }));
}

/** Channels being caught up, and whether something new was heard of meanwhile. */
const catching = new Map<string, boolean>();

/** Fetches what is new. One at a time for each channel, so that no message can be passed over. */
async function catchUp(queries: QueryClient, channelId: string): Promise<void> {
  if (catching.has(channelId)) {
    catching.set(channelId, true);
    return;
  }
  try {
    do {
      catching.set(channelId, false);
      const known = queries.getQueryData<MessageList>(keys.messages(channelId));
      if (!known) return;
      const items = await loadAfter(channelId, known.items.at(-1)?.seq ?? 0);
      if (items.length) setMessages(queries, channelId, (old) => ({ ...old, items: merge(old.items, items) }));
    } while (catching.get(channelId));
  } catch {
    // Loads again when it is next looked at, or when the connection returns.
    void queries.invalidateQueries({ queryKey: keys.messages(channelId) });
  } finally {
    catching.delete(channelId);
  }
}

const addReplies = (queries: QueryClient, channelId: string, threadId: string, replies: Message[]) =>
  queries.setQueryData<Message[]>(keys.thread(channelId, threadId), (old) => old && merge(old, replies));

/** Shows a new version of a message wherever it is on screen. */
export function put(queries: QueryClient, channelId: string, m: Message) {
  const swap = (items: Message[]) => items.map((x) => (x.id === m.id ? m : x));
  setMessages(queries, channelId, (old) => ({ ...old, items: swap(old.items) }));
  if (m.threadId) queries.setQueryData<Message[]>(keys.thread(channelId, m.threadId), (old) => old && swap(old));
  queries.setQueryData<Message>(keys.message(channelId, m.id), (old) => old && m);
  void queries.invalidateQueries({ queryKey: keys.pinned(channelId) });
}

const reload = (queries: QueryClient, channelId: string, id: string) =>
  api<Message>(at(channelId, `/messages/${id}`))
    .then((m) => put(queries, channelId, m))
    .catch(() => undefined);

export function applyEvent(queries: QueryClient, event: LiveEvent) {
  const stale = (queryKey: readonly string[]) => void queries.invalidateQueries({ queryKey });
  switch (event.type) {
    case 'refresh':
      stale(['chat']);
      stale(['events']);
      stale(['requests']);
      stale(['notifications', 'list']);
      resend(queries);
      void catchUpCalls();
      break;
    case 'message':
      stale(keys.list);
      if (event.threadId) {
        void reload(queries, event.channelId, event.threadId);
        stale(keys.thread(event.channelId, event.threadId));
      } else void catchUp(queries, event.channelId);
      break;
    case 'changed':
      stale(keys.list);
      void reload(queries, event.channelId, event.messageId);
      break;
    case 'channels':
      stale(keys.list);
      stale(keys.channel(event.channelId));
      break;
    case 'read':
      stale(keys.channel(event.channelId));
      break;
    case 'notification':
      // It may be an invitation, an answer, a change of time or a decision, which leave and hours follow.
      stale(['events']);
      stale(['requests']);
      stale(['leave']);
      stale(['forms', 'list']);
      stale(['objectives']);
      stale(['knowledge', 'waiting']);
      stale(['notes', 'list']);
      stale(['whiteboards', 'list']);
      stale(['performance']);
      stale(['attendance']);
      stale(['timesheets']);
      stale(['notifications', 'list']);
      stale(['mentions']);
      break;
    case 'call':
      void heardOfCall(event.callId);
      break;
    case 'signal':
      heardSignal(event.callId);
      break;
    // An open whiteboard hears of its own changes itself.
    case 'typing':
    case 'whiteboard':
    case 'pointer':
    case 'whiteboardClosed':
      break;
  }
}

/** Marks everything known of as read. */
export async function markRead(queries: QueryClient, channel: Channel, last: number) {
  const seq = Math.max(last, channel.lastSeq, useLive.getState().latest[channel.id] ?? 0);
  await api(at(channel.id, '/read'), { method: 'POST', body: { seq } });
  queries.setQueryData<Channel>(keys.channel(channel.id), (old) => old && { ...old, readSeq: Math.max(old.readSeq, seq), lastSeq: Math.max(old.lastSeq, seq) });
  queries.setQueryData<Schemas['ConversationListDto']>(keys.list, (old) => old && { ...old, items: old.items.map((c) => (c.id === channel.id ? { ...c, unread: 0, mentions: 0 } : c)) });
}

export interface Outgoing {
  clientId: string;
  channelId: string;
  threadId: string | null;
  body: string;
  mentionIds: string[];
  files: Schemas['FileDto'][];
  /** Empty while it is on its way. */
  error: string;
  /** The server was not reached, so it is worth trying again without being asked. */
  unreachable: boolean;
}
/** Messages not yet confirmed, and what is being written, kept while moving between screens. */
export const useOutbox = create<{ items: Outgoing[]; drafts: Record<string, string> }>(() => ({ items: [], drafts: {} }));

export const setDraft = (key: string, text: string) => useOutbox.setState((s) => ({ drafts: { ...s.drafts, [key]: text } }));
export const discard = (clientId: string) => useOutbox.setState((s) => ({ items: s.items.filter((o) => o.clientId !== clientId) }));

export function send(queries: QueryClient, message: Omit<Outgoing, 'clientId' | 'error' | 'unreachable'>) {
  const item: Outgoing = { ...message, clientId: crypto.randomUUID(), error: '', unreachable: false };
  useOutbox.setState((s) => ({ items: [...s.items, item] }));
  return deliver(queries, item);
}

/** Trying again is safe: the server adds a message with the same clientId only once. */
export async function deliver(queries: QueryClient, item: Outgoing): Promise<void> {
  const update = (change: Partial<Outgoing>) =>
    useOutbox.setState((s) => ({ items: s.items.map((o) => (o.clientId === item.clientId ? { ...o, ...change } : o)) }));
  update({ error: '', unreachable: false });
  const { clientId, channelId, threadId, body, mentionIds, files } = item;
  try {
    const sent = await api<Message>(at(channelId, '/messages'), { method: 'POST', body: { clientId, body, threadId, mentionIds, fileIds: files.map((f) => f.id) } });
    if (threadId) addReplies(queries, channelId, threadId, [sent]);
    else await catchUp(queries, channelId);
    discard(clientId);
    void queries.invalidateQueries({ queryKey: keys.list });
  } catch (error) {
    update({ error: error instanceof Error ? error.message : 'It could not be sent.', unreachable: error instanceof ApiError && error.status === 0 });
  }
}

function resend(queries: QueryClient) {
  for (const item of useOutbox.getState().items) if (item.unreachable) void deliver(queries, item);
}

/** Things done to one message, all answered with its new version. */
export async function act(queries: QueryClient, channelId: string, id: string, what: 'reactions' | 'pin' | 'save', body: object) {
  put(queries, channelId, await api<Message>(at(channelId, `/messages/${id}/${what}`), { method: 'POST', body }));
}

export async function editMessage(queries: QueryClient, channelId: string, id: string, body: string) {
  put(queries, channelId, await api<Message>(at(channelId, `/messages/${id}`), { method: 'PATCH', body: { body } }));
}

export async function deleteMessage(queries: QueryClient, channelId: string, id: string) {
  await api(at(channelId, `/messages/${id}`), { method: 'DELETE' });
  await reload(queries, channelId, id);
}

export async function changeChannel(queries: QueryClient, channelId: string, path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: object) {
  await api(at(channelId, path), { method, body });
  await queries.invalidateQueries({ queryKey: keys.list });
  await queries.invalidateQueries({ queryKey: keys.channel(channelId) });
}
