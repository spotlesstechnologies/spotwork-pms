'use client';

import { Building2, CalendarDays, ClipboardPen, FolderKanban, House, ListChecks, MessagesSquare, Settings, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { LiveUpdates, UnreadBadge } from '@/features/chat/live-updates';
import { NotificationBell } from '@/features/notifications/notifications';
import { AppShell, type ShellConfig } from '@/shared/shell/app-shell';

/** Later phases add their entry here when the module works, not before. */
const config: ShellConfig = {
  accountHref: '/settings',
  Header: NotificationBell,
  nav: [
    { href: '/', label: 'Home', icon: House },
    { href: '/chat', label: 'Chat', icon: MessagesSquare, Badge: UnreadBadge },
    { href: '/projects', label: 'Projects', icon: FolderKanban },
    { href: '/tasks', label: 'My tasks', icon: ListChecks },
    { href: '/calendar', label: 'Calendar', icon: CalendarDays },
    { href: '/reports', label: 'Daily reports', icon: ClipboardPen },
    { href: '/people', label: 'People', icon: Users, permission: 'employee.read' },
    { href: '/teams', label: 'Teams', icon: Building2, permission: 'team.read' },
    { href: '/settings', label: 'Settings', icon: Settings },
  ],
};

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell config={config}>
      <LiveUpdates />
      {children}
    </AppShell>
  );
}
