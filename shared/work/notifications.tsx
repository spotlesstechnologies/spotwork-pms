'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { keepPreviousData, type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Bell, BookOpen, CalendarDays, ClipboardPen, Clock, ListChecks, type LucideIcon, Megaphone, MessagesSquare, FileQuestion, PhoneMissed, ShieldAlert, Stamp, Target } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { formatDateTime } from '../lib/format';
import { useMe } from '../lib/session';
import { EmptyState, Loading, Pager, QueryView } from '../ui/data';
import { FormError } from '../ui/form';
import { Button, PageHeader, Panel } from '../ui/primitives';
import { keepPush } from './push';

type Item = Schemas['NotificationDto'];

const ICONS: Record<Item['topic'], LucideIcon> = {
  TASKS: ListChecks,
  MENTIONS: AtSign,
  MESSAGES: MessagesSquare,
  EVENTS: CalendarDays,
  DEADLINES: Clock,
  REPORTS: ClipboardPen,
  APPROVALS: Stamp,
  FORMS: FileQuestion,
  GOALS: Target,
  KNOWLEDGE: BookOpen,
  CALLS: PhoneMissed,
  ANNOUNCEMENTS: Megaphone,
  SECURITY: ShieldAlert,
};

const useNotifications = (query: { page?: number; pageSize: number; unread?: boolean }) =>
  useQuery({
    queryKey: ['notifications', 'list', query],
    queryFn: () => api<Schemas['NotificationPageDto']>('/notifications', { query }),
    // The live connection brings news at once. This is for when it is down.
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
const useNewest = () => useNotifications({ pageSize: 8 });

async function markRead(queries: QueryClient, body: { ids?: string[]; link?: string }) {
  await api('/notifications/read', { method: 'POST', body });
  await queries.invalidateQueries({ queryKey: ['notifications', 'list'] });
}
/** Opening something matters more than the mark. It stays unread, and can be marked again. */
const opened = (queries: QueryClient, n: Item) => {
  if (!n.read) void markRead(queries, { ids: [n.id] }).catch(() => undefined);
};

/** Parts of the staff app, such as "forms" or "goals/reviews", which the administration portal has no pages for. */
interface Elsewhere {
  staffOnly?: string[];
}
const isElsewhere = (n: Item, staffOnly: string[] = []) => staffOnly.some((part) => n.link.startsWith(`/${part}`) && !/^[\w-]/.test(n.link.slice(part.length + 1)));

/** In the header of every page. */
export function NotificationBell({ staffOnly }: Elsewhere) {
  const queries = useQueryClient();
  const me = useMe();
  const newest = useNewest();
  const unread = newest.data?.unread ?? 0;
  useSeenHere(unread);
  useEffect(() => void keepPush(me.id).catch(() => undefined), [me.id]);
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell className="size-5" />
          {unread ? (
            <span aria-hidden className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-alert px-1 text-center text-xs leading-5 font-bold text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} collisionPadding={8} aria-label="Notifications" className="z-50 flex max-h-[min(34rem,calc(100dvh-5rem))] w-96 max-w-[calc(100vw-1rem)] flex-col rounded-lg border border-line bg-raised shadow-xl">
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {newest.data ? null : <Loading rows={3} />}
            {newest.data?.items.length === 0 ? <p className="px-3 py-5 text-muted">Nothing has happened yet.</p> : null}
            {newest.data?.items.map((n) => (
              <Menu.Item key={n.id} asChild onSelect={() => opened(queries, n)}>
                {isElsewhere(n, staffOnly) ? (
                  <div className="flex gap-3 rounded px-3 py-2.5 outline-none data-highlighted:bg-sunken">
                    <Entry item={n} elsewhere />
                  </div>
                ) : (
                  <Link href={n.link} className="flex gap-3 rounded px-3 py-2.5 outline-none data-highlighted:bg-sunken">
                    <Entry item={n} />
                  </Link>
                )}
              </Menu.Item>
            ))}
          </div>
          <div className="flex flex-wrap justify-between gap-1 border-t border-line p-1.5">
            <Menu.Item asChild>
              <Link href="/notifications" className="rounded px-3 py-1.5 font-medium text-primary underline outline-none data-highlighted:bg-sunken">
                All notifications
              </Link>
            </Menu.Item>
            {unread ? (
              <Menu.Item className="cursor-pointer rounded px-3 py-1.5 font-medium outline-none data-highlighted:bg-sunken" onSelect={() => void markRead(queries, {}).catch(() => undefined)}>
                Mark all as read
              </Menu.Item>
            ) : null}
          </div>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Entry({ item: n, elsewhere }: { item: Item; elsewhere?: boolean }) {
  const Icon = ICONS[n.topic];
  return (
    <>
      <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', n.read ? 'text-muted' : n.topic === 'SECURITY' ? 'text-bad' : 'text-primary')} />
      <span className="min-w-0 flex-1 break-words">
        <span className={cn('block', !n.read && 'font-semibold')}>
          {n.read ? null : <span className="sr-only">Unread: </span>}
          {n.title}
        </span>
        {n.detail ? <span className="block text-sm">{n.detail}</span> : null}
        <span className="block text-sm text-muted">{formatDateTime(n.createdAt)}{elsewhere ? '. Open this in the staff app.' : null}</span>
      </span>
      {n.read ? null : <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full bg-primary" />}
    </>
  );
}

/** Someone looking at a page has seen what a notification about it would tell them. */
function useSeenHere(unread: number) {
  const queries = useQueryClient();
  const path = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    if (!unread) return;
    const see = () => {
      if (document.visibilityState !== 'visible') return;
      const link = search ? `${path}?${search}` : path;
      markRead(queries, { link }).catch(() => undefined);
    };
    see();
    document.addEventListener('visibilitychange', see);
    return () => document.removeEventListener('visibilitychange', see);
  }, [unread, path, search, queries]);
}

export function Notifications({ staffOnly }: Elsewhere) {
  const queries = useQueryClient();
  const [unread, setUnread] = useState(false);
  const [page, setPage] = useState(1);
  const list = useNotifications({ page, pageSize: 20, ...(unread ? { unread } : {}) });
  const all = useMutation({ mutationFn: () => markRead(queries, {}) });
  return (
    <>
      <PageHeader
        title="Notifications"
        description={
          <>
            Kept for 90 days. Choose what you hear about in <Link href="/settings#notifications" className="font-medium text-primary underline">Settings</Link>.
          </>
        }
        actions={
          <>
            <Button variant="secondary" aria-pressed={unread} className="aria-pressed:border-primary aria-pressed:bg-primary-soft" onClick={() => { setUnread(!unread); setPage(1); }}>
              Unread only
            </Button>
            <Button variant="secondary" disabled={!list.data?.unread} busy={all.isPending} onClick={() => all.mutate()}>
              Mark all as read
            </Button>
          </>
        }
      />
      <FormError error={all.error} />
      <Panel>
        <QueryView query={list}>
          {(data) =>
            data.items.length ? (
              <>
                <ul className="divide-y divide-line">
                  {data.items.map((n) => (
                    <li key={n.id}>
                      {isElsewhere(n, staffOnly) ? (
                        <div className="flex gap-3 px-5 py-3.5">
                          <Entry item={n} elsewhere />
                        </div>
                      ) : (
                        <Link href={n.link} onClick={() => opened(queries, n)} className="flex gap-3 px-5 py-3.5 hover:bg-sunken">
                          <Entry item={n} />
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
                <Pager {...data} noun={['notification', 'notifications']} onPage={setPage} />
              </>
            ) : (
              <EmptyState title={unread ? 'You have read everything.' : 'Nothing has happened yet.'}>
                You are told here about your tasks, mentions, deadlines and reports.
              </EmptyState>
            )
          }
        </QueryView>
      </Panel>
    </>
  );
}
