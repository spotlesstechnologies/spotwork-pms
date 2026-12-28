'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, Info, Pin, X } from 'lucide-react';
import Link from 'next/link';
import { Fragment, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { formatDateTime, plural } from '../lib/format';
import { useMe } from '../lib/session';
import { ErrorState, Loading, QueryView } from '../ui/data';
import { DropArea } from '../ui/files';
import { FormError } from '../ui/form';
import { Button, buttonStyles, Notice } from '../ui/primitives';
import { CallButtons, GroupCallButtons } from './call-window';
import { continues, dayLabel, dayOf, nameList } from './chat-text';
import { Composer, takeFiles, Unsent } from './composer';
import { type Channel, changeChannel, loadBackTo, loadOlder, markRead, type Message as MessageDto, useChannel, useMessage, useMessages, useOutbox, useThread } from './data';
import { Details, PinnedMessages } from './details';
import { useLive } from './live';
import { Message } from './message';
import { AddPerson } from './start';

export function ConversationScreen({ id, threadId, messageId }: { id: string; threadId?: string; messageId?: string }) {
  const queries = useQueryClient();
  const channel = useChannel(id);
  // Removed from it, perhaps while it was open: nothing of it stays on screen or in memory.
  const gone = channel.error instanceof ApiError && channel.error.status === 404;
  useEffect(() => {
    if (gone) for (const kind of ['messages', 'thread', 'message', 'pinned']) queries.removeQueries({ queryKey: ['chat', kind, id] });
  }, [gone, id, queries]);
  if (gone) return <ErrorState error={channel.error} />;
  if (!channel.data) return channel.isError ? <ErrorState error={channel.error} onRetry={() => void channel.refetch()} /> : <Loading rows={8} label="Opening the conversation" />;
  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <Droppable channel={channel.data} name={id} className={threadId ? 'flex min-w-0 flex-1 flex-col max-lg:hidden' : 'flex min-w-0 flex-1 flex-col'}>
        <Header channel={channel.data} />
        <Messages channel={channel.data} messageId={messageId} />
        <Foot channel={channel.data} />
      </Droppable>
      {threadId ? <Thread key={threadId} channel={channel.data} threadId={threadId} /> : null}
    </div>
  );
}

/** Files can be dropped anywhere on a conversation the reader may write in. */
function Droppable({ channel, name, className, children }: { channel: Channel; name: string; className: string; children: ReactNode }) {
  return channel.canPost ? (
    <DropArea onFiles={(files) => takeFiles(name, files)} className={className}>
      {children}
    </DropArea>
  ) : (
    <div className={className}>{children}</div>
  );
}

function Header({ channel: c }: { channel: Channel }) {
  const [open, setOpen] = useState<'details' | 'pinned' | null>(null);
  const other = c.kind === 'DIRECT' ? c.people.find((p) => c.others.some((o) => o.id === p.id)) : undefined;
  const about =
    c.kind === 'CHANNEL'
      ? c.topic
      : other
        ? [other.jobTitle, other.quietUntil ? `Do not disturb until ${formatDateTime(other.quietUntil)}` : other.online ? 'Online' : ''].filter(Boolean).join('. ')
        : '';
  return (
    <header className="flex items-center gap-2 border-b border-line px-4 py-2.5">
      <Link href="/chat" aria-label="All conversations" className={buttonStyles({ variant: 'ghost', size: 'icon', className: 'lg:hidden' })}>
        <ArrowLeft />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold">{c.name}</h1>
        {about ? <p className="truncate text-sm text-muted">{about}</p> : null}
      </div>
      {c.kind === 'DIRECT' ? other && c.canPost ? <CallButtons channelId={c.id} name={c.name} /> : null : c.joined ? <GroupCallButtons channelId={c.id} name={c.name} people={c.peopleCount} canCall={c.canPost} /> : null}
      {/* Announcements reach everyone without being added. */}
      {c.canAdd && !c.announceOnly ? <AddPerson channel={c} compact /> : null}
      <Button variant="ghost" size="icon" aria-label="Pinned messages" onClick={() => setOpen('pinned')}>
        <Pin />
      </Button>
      <Button variant="ghost" size="icon" aria-label={c.kind === 'CHANNEL' ? 'About this channel' : 'People here'} onClick={() => setOpen('details')}>
        <Info />
      </Button>
      <Details channel={c} open={open === 'details'} onOpenChange={(o) => setOpen(o ? 'details' : null)} />
      <PinnedMessages channel={c} open={open === 'pinned'} onOpenChange={(o) => setOpen(o ? 'pinned' : null)} />
    </header>
  );
}

function Foot({ channel: c }: { channel: Channel }) {
  const queries = useQueryClient();
  const join = useMutation({ mutationFn: () => changeChannel(queries, c.id, '/join', 'POST') });
  if (c.canPost) {
    return (
      <>
        <Typing channel={c} />
        <Composer channel={c} label={`Message ${c.name}`} />
      </>
    );
  }
  return (
    <div className="border-t border-line p-4">
      {c.archived ? (
        <p className="text-muted">This channel is archived. You can still read it.</p>
      ) : !c.joined ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted">You are reading a public channel. Join it to write and to hear about new messages.</p>
          <Button busy={join.isPending} onClick={() => join.mutate()}>
            Join channel
          </Button>
          <FormError error={join.error} />
        </div>
      ) : c.kind === 'DIRECT' ? (
        <p className="text-muted">{c.name} no longer has an active account.</p>
      ) : (
        <p className="text-muted">Only the managers of this channel write here.</p>
      )}
    </div>
  );
}

function Typing({ channel }: { channel: Channel }) {
  const typing = useLive((s) => s.typing[channel.id]);
  const names = (typing ?? []).flatMap((id) => channel.people.find((p) => p.id === id)?.firstName ?? []);
  return (
    <p className="h-6 px-4 text-sm text-muted" aria-live="off">
      {names.length ? `${nameList(names)} ${names.length === 1 ? 'is' : 'are'} typing` : ''}
    </p>
  );
}

/** Shown only when the connection stays away, not for a blink. */
function Disconnected() {
  const connected = useLive((s) => s.connected);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (connected !== false) return;
    const timer = setTimeout(() => setShown(true), 3000);
    return () => {
      clearTimeout(timer);
      setShown(false);
    };
  }, [connected]);
  return shown ? (
    <div className="px-4 pt-3">
      <Notice tone="warn" role="status">
        You are not connected. New messages will appear when the connection is back.
      </Notice>
    </div>
  ) : null;
}

const NEAR = 80;

function Messages({ channel, messageId }: { channel: Channel; messageId?: string }) {
  const queries = useQueryClient();
  const me = useMe();
  const query = useMessages(channel.id);
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  /** Distance from the bottom to keep while older messages are added above. */
  const hold = useRef<number | null>(null);
  const seen = useRef(0);
  const [below, setBelow] = useState(false);
  const older = useMutation({
    mutationFn: async () => {
      hold.current = box.current ? box.current.scrollHeight - box.current.scrollTop : null;
      await loadOlder(queries, channel.id);
    },
  });
  // Where the reader had got to when they came here. The line does not move while they read.
  const [readTo] = useState(channel.readSeq);
  const items = query.data?.items;
  const last = items?.at(-1)?.seq ?? 0;
  const waiting = useOutbox((s) => s.items.filter((o) => o.channelId === channel.id && !o.threadId).length);
  const latest = useLive((s) => s.latest[channel.id] ?? 0);

  const toEnd = () => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  };
  useLayoutEffect(() => {
    if (!box.current || !items) return;
    if (hold.current !== null) {
      box.current.scrollTop = box.current.scrollHeight - hold.current;
      hold.current = null;
    } else if (atEnd.current) toEnd();
    else if (last > seen.current) setBelow(true);
    seen.current = last;
    // Only a change at either end moves anything.
  }, [items?.[0]?.id, last, waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reads only what is in front of someone: the end of the list, in a tab they are looking at.
  const [reading, setReading] = useState(0);
  useEffect(() => {
    const look = () => setReading((n) => n + 1);
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  useEffect(() => {
    if (!channel.joined || !items || document.hidden || !atEnd.current) return;
    if (channel.readSeq >= Math.max(last, channel.lastSeq, latest)) return;
    // Tried again with the next message, or the next look.
    markRead(queries, channel, last).catch(() => undefined);
  }, [channel, items, last, latest, reading, queries]);

  useShow(channel.id, messageId, Boolean(items), () => {
    atEnd.current = false;
  });

  const receipt = readReceipt(channel, items ?? [], me.id);
  const firstNew = channel.joined ? items?.find((m) => m.seq > readTo && m.author?.id !== me.id)?.id : undefined;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <Disconnected />
      <div
        ref={box}
        tabIndex={0}
        role="log"
        aria-label="Messages"
        aria-busy={older.isPending}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]"
        onScroll={(e) => {
          const el = e.currentTarget;
          const end = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR;
          if (end && !atEnd.current) setReading((n) => n + 1);
          atEnd.current = end;
          if (end) setBelow(false);
        }}
      >
        <QueryView query={query} rows={6}>
          {(data) => (
            <>
              {data.more ? (
                <div className="p-3 text-center">
                  <Button size="sm" variant="secondary" busy={older.isPending} onClick={() => older.mutate()}>
                    Show earlier messages
                  </Button>
                  <FormError error={older.error} />
                </div>
              ) : (
                <p className="mt-auto px-4 pt-6 pb-2 text-muted">
                  {channel.kind === 'CHANNEL' ? `This is the beginning of ${channel.name}.` : 'Only the people here can read this conversation.'}
                  {channel.canAdd && channel.peopleCount === 1 ? ' You are the only one here. Add people to write to them and call them.' : ''}
                </p>
              )}
              <ol className="pb-4">
                {data.items.map((m, i) => (
                  <Fragment key={m.id}>
                    {i === 0 || dayOf(data.items[i - 1]!.createdAt) !== dayOf(m.createdAt) ? (
                      <li className="flex items-center gap-3 px-4 pt-4 pb-1 text-sm font-medium text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
                        {dayLabel(m.createdAt)}
                      </li>
                    ) : null}
                    {m.id === firstNew ? (
                      <li className="flex items-center gap-3 px-4 pt-2 text-sm font-semibold text-bad after:h-px after:flex-1 after:bg-bad">New</li>
                    ) : null}
                    <Message
                      message={m}
                      channel={channel}
                      compact={m.id !== firstNew && continues(data.items[i - 1], m)}
                      highlighted={m.id === messageId}
                      footer={receipt?.id === m.id ? <p className="text-sm text-muted">{receipt.text}</p> : null}
                    />
                  </Fragment>
                ))}
                <Unsent channelId={channel.id} />
              </ol>
            </>
          )}
        </QueryView>
      </div>
      {below ? (
        <Button size="sm" className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow-lg" onClick={toEnd}>
          <ArrowDown aria-hidden /> New messages
        </Button>
      ) : null}
    </div>
  );
}

/** Brings one message into view, loading further back when it is not on screen yet. */
function useShow(channelId: string, messageId: string | undefined, ready: boolean, leaveEnd: () => void) {
  const queries = useQueryClient();
  const shown = useRef<string>(undefined);
  useEffect(() => {
    if (!messageId || !ready || shown.current === messageId) return;
    shown.current = messageId;
    void (async () => {
      const m = await api<MessageDto>(`/chat/channels/${channelId}/messages/${messageId}`);
      leaveEnd();
      await loadBackTo(queries, channelId, m.seq);
      requestAnimationFrame(() => {
        const el = document.getElementById(`message-${m.id}`);
        el?.scrollIntoView({ block: 'center' });
        el?.focus({ preventScroll: true });
      });
    })().catch(() => undefined);
  }, [channelId, messageId, ready, queries, leaveEnd]);
}

/** Under the reader's own last message, and only between chosen people. */
function readReceipt(c: Channel, items: MessageDto[], me: string) {
  const mine = items.at(-1);
  if (c.kind === 'CHANNEL' || !mine || mine.author?.id !== me || mine.deleted) return null;
  const others = c.people.filter((p) => p.id !== me);
  const readers = others.filter((p) => (p.readSeq ?? 0) >= mine.seq);
  if (!readers.length) return { id: mine.id, text: 'Sent' };
  if (c.kind === 'DIRECT') return { id: mine.id, text: 'Read' };
  return { id: mine.id, text: readers.length === others.length ? 'Read by everyone' : `Read by ${nameList(readers.map((p) => p.firstName))}` };
}

function Thread({ channel, threadId }: { channel: Channel; threadId: string }) {
  const root = useMessage(channel.id, threadId);
  const replies = useThread(channel.id, threadId);
  const end = useRef<HTMLDivElement>(null);
  const count = replies.data?.length ?? 0;
  const waiting = useOutbox((s) => s.items.filter((o) => o.threadId === threadId).length);
  useEffect(() => {
    end.current?.scrollTo({ top: end.current.scrollHeight });
  }, [count, waiting]);
  return (
    <aside aria-label="Thread" className="flex w-full min-w-0 border-line lg:w-96 lg:shrink-0 lg:border-l">
      <Droppable channel={channel} name={threadId} className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Thread</h2>
          <p className="truncate text-sm text-muted">{channel.name}</p>
        </div>
        <Link href={`/chat/${channel.id}`} scroll={false} aria-label="Close thread" className={buttonStyles({ variant: 'ghost', size: 'icon' })}>
          <X />
        </Link>
      </header>
      <div ref={end} tabIndex={0} role="log" aria-label="Replies" className="min-h-0 flex-1 overflow-y-auto pt-3">
        <QueryView query={root} rows={2}>
          {(m) => (
            <ol>
              <Message message={m} channel={channel} inThread />
            </ol>
          )}
        </QueryView>
        <p className="flex items-center gap-3 px-4 py-2 text-sm text-muted after:h-px after:flex-1 after:bg-line">{plural(count, 'reply', 'replies')}</p>
        <QueryView query={replies} rows={2}>
          {(items) => (
            <ol className="pb-4">
              {items.map((m, i) => (
                <Message key={m.id} message={m} channel={channel} inThread compact={continues(items[i - 1], m)} />
              ))}
              <Unsent channelId={channel.id} threadId={threadId} />
            </ol>
          )}
        </QueryView>
      </div>
      {channel.canPost && !root.data?.deleted ? <Composer channel={channel} threadId={threadId} label="Reply in thread" /> : null}
      </Droppable>
    </aside>
  );
}
