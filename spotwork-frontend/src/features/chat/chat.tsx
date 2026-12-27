'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, Bookmark, Hash, Lock, Megaphone, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { formatDateTime, plural } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { Attachments } from '@/shared/ui/files';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { Input, Select } from '@/shared/ui/form';
import { Avatar, Button, buttonStyles } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { type Conversation, useConversations } from './data';
import { authorOf, Body } from './message';
import { BrowseChannels, NewChannel, NewConversation } from './start';

const menuItem = 'flex h-9 cursor-pointer items-center gap-3 rounded px-3 outline-none data-highlighted:bg-sunken [&_svg]:size-4';

/** The list beside whatever is open. A phone shows one or the other. */
export function ChatFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const inside = path !== '/chat';
  return (
    <div className="flex h-[calc(100dvh-7.75rem)] min-h-96 overflow-hidden rounded-lg border border-line bg-surface">
      <Sidebar current={path.split('/')[2]} hiddenOnPhone={inside} />
      <div className={cn('flex min-w-0 flex-1 flex-col', !inside && 'max-lg:hidden')}>{children}</div>
    </div>
  );
}

function Sidebar({ current, hiddenOnPhone }: { current?: string; hiddenOnPhone: boolean }) {
  const router = useRouter();
  const directory = useCan()('employee.read');
  const conversations = useConversations();
  const [open, setOpen] = useState<'message' | 'channel' | 'browse' | null>(null);
  const opened = (what: typeof open) => ({ open: open === what, onOpenChange: (o: boolean) => setOpen(o ? what : null) });
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const words = new FormData(event.currentTarget).get('search');
    if (typeof words === 'string' && words.trim().length > 1) router.push(`/chat/search?q=${encodeURIComponent(words.trim())}`);
  };
  return (
    <section aria-label="Conversations" className={cn('flex w-full flex-col border-line lg:w-72 lg:shrink-0 lg:border-r', hiddenOnPhone && 'max-lg:hidden')}>
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <h2 className="text-lg font-semibold">Chat</h2>
        <Menu.Root>
          <Menu.Trigger className={buttonStyles({ size: 'sm' })}>
            <Plus aria-hidden /> New
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="end" className="z-50 w-52 rounded-lg border border-line bg-raised p-1.5 shadow-xl">
              {directory ? (
                <Menu.Item className={menuItem} onSelect={() => setOpen('message')}>
                  Message
                </Menu.Item>
              ) : null}
              <Menu.Item className={menuItem} onSelect={() => setOpen('channel')}>
                Channel
              </Menu.Item>
              <Menu.Item className={menuItem} onSelect={() => setOpen('browse')}>
                Join a channel
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <form role="search" onSubmit={search} className="px-4 pb-2">
        <Input type="search" name="search" aria-label="Search messages" placeholder="Search messages" minLength={2} maxLength={100} required />
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <QueryView query={conversations}>
          {({ items }) => {
            const channels = items.filter((c) => c.kind === 'CHANNEL' && !c.archived).sort((a, b) => a.name.localeCompare(b.name));
            const direct = items.filter((c) => c.kind !== 'CHANNEL');
            const archived = items.filter((c) => c.archived);
            return (
              <>
                <Link href="/chat/saved" aria-current={current === 'saved' ? 'page' : undefined} className={row(current === 'saved')}>
                  <Bookmark aria-hidden className="size-4 text-muted" /> Saved messages
                </Link>
                <Group title="Channels" items={channels} current={current} empty="You are in no channel yet." />
                <Group title="Direct messages" items={direct} current={current} empty="Nobody has written to you yet." />
                {archived.length ? <Group title="Archived" items={archived} current={current} /> : null}
              </>
            );
          }}
        </QueryView>
      </div>
      <Quiet />
      <NewConversation {...opened('message')} />
      <NewChannel {...opened('channel')} />
      <BrowseChannels {...opened('browse')} />
    </section>
  );
}

const row = (active: boolean) =>
  cn('flex min-h-9 items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-sunken', active && 'bg-primary-soft font-semibold hover:bg-primary-soft');

function Group({ title, items, current, empty }: { title: string; items: Conversation[]; current?: string; empty?: string }) {
  return (
    <section className="mt-3">
      <h3 className="px-2 pb-1 text-sm font-medium text-muted">{title}</h3>
      {items.length ? (
        <ul aria-label={title}>
          {items.map((c) => (
            <li key={c.id}>
              <Link href={`/chat/${c.id}`} aria-current={c.id === current ? 'page' : undefined} className={row(c.id === current)}>
                <Face conversation={c} />
                <span className={cn('min-w-0 flex-1 truncate', c.unread && !c.muted && 'font-semibold')}>{c.name}</span>
                {c.muted ? <BellOff role="img" aria-label="Muted" className="size-4 shrink-0 text-muted" /> : null}
                {c.unread && (!c.muted || c.mentions) ? (
                  <span className={cn('rounded-full px-2 py-0.5 text-xs leading-4 font-bold', c.mentions ? 'bg-primary text-on-primary' : 'bg-sunken')}>
                    {c.mentions ? '@ ' : ''}
                    {c.unread > 99 ? '99+' : c.unread}
                    <span className="sr-only"> unread{c.mentions ? `, ${plural(c.mentions, 'mentions you', 'mention you')}` : ''}</span>
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-2 text-sm text-muted">{empty}</p>
      )}
    </section>
  );
}

function Face({ conversation: c }: { conversation: Conversation }) {
  const [person] = c.others;
  if (c.kind === 'DIRECT' && person) {
    return (
      <span className="relative shrink-0">
        <Avatar person={person} className="size-7 text-xs" />
        {c.online ? (
          <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface bg-good">
            <span className="sr-only">Online, </span>
          </span>
        ) : null}
      </span>
    );
  }
  const [Icon, name] = c.kind === 'GROUP' ? ([Users, 'Group'] as const) : c.isPrivate ? ([Lock, 'Private'] as const) : c.announceOnly ? ([Megaphone, 'Announcements'] as const) : ([Hash, 'Public'] as const);
  return <Icon role="img" aria-label={name} className="size-4 shrink-0 text-muted" />;
}

/** Do not disturb. Others see until when. */
function Quiet() {
  const queries = useQueryClient();
  const settings = useQuery({ queryKey: ['chat', 'settings'], queryFn: () => api<Schemas['ChatSettingsDto']>('/chat/settings/mine'), refetchInterval: 60_000 });
  const until = settings.data?.quietUntil;
  const choose = async (minutes: number | null) => {
    try {
      queries.setQueryData(['chat', 'settings'], await api<Schemas['ChatSettingsDto']>('/chat/settings/mine', { method: 'PATCH', body: { quietMinutes: minutes } }));
      toast(minutes ? 'Colleagues can see that you do not want to be disturbed' : 'Do not disturb is off');
    } catch {
      toast('That could not be changed. Try again.');
    }
  };
  return (
    <div className="border-t border-line p-3">
      {until ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm">Do not disturb until {formatDateTime(until)}</p>
          <Button size="sm" variant="secondary" aria-label="Turn off do not disturb" onClick={() => void choose(null)}>
            Turn off
          </Button>
        </div>
      ) : (
        <Select aria-label="Do not disturb" value="" onChange={(e) => void choose(Number(e.target.value))}>
          <option value="">Do not disturb: off</option>
          <option value="30">For 30 minutes</option>
          <option value="60">For 1 hour</option>
          <option value="240">For 4 hours</option>
          <option value="1440">For a day</option>
        </Select>
      )}
    </div>
  );
}

export function ChatStart() {
  return (
    <div className="m-auto max-w-sm p-6">
      <h1 className="text-xl font-semibold">Talk with your colleagues</h1>
      <p className="mt-1 text-muted">Choose a conversation, or start one with New. Private channels and direct messages can be read only by the people in them.</p>
    </div>
  );
}

export function FoundMessages({ words }: { words?: string }) {
  const found = useQuery({
    queryKey: ['chat', 'found', words ?? 'saved'],
    queryFn: () => api<Schemas['FoundMessageListDto']>('/chat/messages', { query: words === undefined ? { saved: true } : { search: words } }),
  });
  return (
    <>
      <header className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <h1 className="min-w-0 flex-1 truncate py-1.5 text-lg font-semibold">{words === undefined ? 'Saved messages' : `Messages with “${words}”`}</h1>
        <Link href="/chat" className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'lg:hidden' })}>
          All conversations
        </Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto" tabIndex={0} role="region" aria-label="Results">
        <QueryView query={found}>
          {({ items, total }) =>
            items.length ? (
              <>
                <ul className="divide-y divide-line">
                  {items.map(({ message: m, channelId, channelName }) => (
                    <li key={m.id} className="px-4 py-3">
                      <p className="text-sm">
                        <span className="font-semibold">{authorOf(m)}</span> <span className="text-muted">in {channelName}, {formatDateTime(m.createdAt)}</span>
                      </p>
                      <Body message={m.body ? m : { ...m, body: m.forwarded?.body ?? '' }} />
                      <Attachments files={m.files} />
                      <Link
                        href={m.threadId ? `/chat/${channelId}?thread=${m.threadId}` : `/chat/${channelId}?message=${m.id}`}
                        className="text-sm font-medium text-primary underline"
                      >
                        Show in conversation
                      </Link>
                    </li>
                  ))}
                </ul>
                {total > items.length ? <p className="border-t border-line px-4 py-3 text-sm text-muted">The newest {items.length} of {total}. Add a word to narrow it down.</p> : null}
              </>
            ) : words === undefined ? (
              <EmptyState title="Nothing is saved.">Save a message to find it here later. Nobody else can see what you save.</EmptyState>
            ) : (
              <EmptyState title="No message has all of these words.">Only conversations you can read are searched.</EmptyState>
            )
          }
        </QueryView>
      </div>
    </>
  );
}
