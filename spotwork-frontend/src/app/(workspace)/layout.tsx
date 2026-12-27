'use client';

import { Activity, Building2, CalendarDays, ClipboardPen, FolderKanban, House, ListChecks, MessagesSquare, Settings, Users } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LiveUpdates, UnreadBadge, useUnread } from '@/features/chat/live-updates';
import { Presence, PresenceMenu } from '@/features/chat/presence';
import { CreateDialogs, CreateMenu, useCreations } from '@/features/create';
import { Favourites } from '@/features/favourites';
import { NotificationBell } from '@/features/notifications/notifications';
import { AppShell, type ShellConfig } from '@/shared/shell/app-shell';
import { buttonStyles } from '@/shared/ui/primitives';

/** Later phases add their entry here when the module works, not before. */
const config: ShellConfig = {
  accountHref: '/settings',
  Header,
  SidebarExtra: Favourites,
  Presence,
  PresenceMenu,
  useActions,
  records: { project: (p) => `/projects/${p.id}`, task: (t) => `/tasks/${t.ref}`, person: (p) => `/people/${p.id}` },
  nav: [
    { href: '/', label: 'Home', icon: House, key: 'h' },
    {
      href: '/tasks',
      label: 'My work',
      icon: ListChecks,
      key: 'w',
      views: [
        { href: '/tasks', label: 'Assigned to me' },
        { href: '/tasks?state=DUE_TODAY', label: 'Due today' },
        { href: '/tasks?state=OVERDUE', label: 'Overdue' },
        { href: '/tasks?view=created', label: 'Created by me' },
        { href: '/tasks?view=watching', label: 'Watching' },
      ],
    },
    { href: '/activity', label: 'Activity', icon: Activity, key: 'a' },
    { href: '/chat', label: 'Chat', icon: MessagesSquare, Badge: UnreadBadge, key: 'c' },
    {
      href: '/projects',
      label: 'Projects',
      icon: FolderKanban,
      key: 'p',
      views: [
        { href: '/projects', label: 'All' },
        { href: '/projects?view=mine', label: 'Mine' },
        { href: '/projects?view=favourites', label: 'Favourites' },
        { href: '/projects?view=timeline', label: 'Timeline' },
      ],
    },
    { href: '/calendar', label: 'Calendar', icon: CalendarDays, key: 'k' },
    { href: '/reports', label: 'Daily reports', icon: ClipboardPen, key: 'r' },
    { href: '/people', label: 'Employees', icon: Users, permission: 'employee.read', key: 'e' },
    { href: '/teams', label: 'Teams', icon: Building2, permission: 'team.read', key: 't' },
    { href: '/settings', label: 'Settings', icon: Settings },
  ],
};

function useActions() {
  const creations = useCreations();
  return {
    commands: creations.map(({ name, icon, start }) => ({ name, icon, run: start })),
    shortcuts: creations.flatMap(({ name, keys, start }) => (keys ? [{ keys, name, run: start }] : [])),
  };
}

function Header() {
  const unread = useUnread();
  return (
    <>
      <CreateMenu />
      <Link href="/chat" aria-label={unread ? `Messages, ${unread} unread` : 'Messages'} className={buttonStyles({ variant: 'ghost', size: 'icon', className: 'relative max-sm:hidden' })}>
        <MessagesSquare aria-hidden className="size-5" />
        {unread ? (
          <span aria-hidden className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-spot px-1 text-center text-xs leading-5 font-bold text-nav">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </Link>
      <NotificationBell />
    </>
  );
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell config={config}>
      <LiveUpdates />
      <CreateDialogs />
      {children}
    </AppShell>
  );
}
