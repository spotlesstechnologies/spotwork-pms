'use client';

import { Activity, BookOpen, Building2, ChartNoAxesColumn, CalendarDays, CalendarOff, ClipboardPen, Clock, Columns3, Files, FileQuestion, FolderKanban, GanttChart, Gauge, House, ListChecks, ListTodo, MessagesSquare, NotebookPen, Presentation, RefreshCw, Settings, Sparkles, Stamp, Target, Users, Video } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LiveUpdates, UnreadBadge, useUnread } from '@/features/chat/live-updates';
import { Presence, PresenceMenu } from '@/features/chat/presence';
import { CreateDialogs, CreateMenu, useCreations } from '@/features/create';
import { Favourites } from '@/features/favourites';
import { OpenTasksBadge } from '@/features/my-tasks';
import { FormsBadge } from '@/features/forms';
import { RequestsBadge } from '@/features/requests';
import { TaskDrawer } from '@/features/task-drawer';
import { NotificationBell } from '@/features/notifications/notifications';
import { AppShell, type ShellConfig } from '@/shared/shell/app-shell';
import { buttonStyles } from '@/shared/ui/primitives';

/** Later phases add their entry here when the module works, not before. */
const config: ShellConfig = {
  accountHref: '/settings',
  tagline: 'Business Work Platform',
  home: 'Workspace',
  Header,
  SidebarExtra: Favourites,
  Presence,
  PresenceMenu,
  useActions,
  records: { project: (p) => `/projects/${p.id}`, task: (t) => `/tasks/${t.ref}`, person: (p) => `/people/${p.id}`, file: (f) => f.link },
  nav: [
    { section: 'Workspace', href: '/', label: 'Dashboard', icon: House, key: 'h' },
    {
      section: 'Workspace',
      href: '/tasks',
      label: 'My Work',
      Badge: OpenTasksBadge,
      viewsOnPage: true,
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
    { section: 'Workspace', href: '/activity', label: 'Activity', icon: Activity, key: 'a' },
    { section: 'Workspace', href: '/tasks?view=all', label: 'Tasks', icon: ListTodo },
    {
      section: 'Workspace',
      viewsOnPage: true,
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
    { section: 'Workspace', href: '/boards', label: 'Boards', icon: Columns3, key: 'b' },
    { section: 'Workspace', href: '/sprints', label: 'Sprints', icon: RefreshCw, key: 's' },
    { section: 'Workspace', href: '/roadmap', label: 'Roadmap', icon: GanttChart, key: 'o' },
    { section: 'Collaboration', href: '/calendar', label: 'Calendar', icon: CalendarDays, key: 'k' },
    { section: 'Collaboration', href: '/meetings', label: 'Meetings', icon: Video, key: 'm' },
    { section: 'Collaboration', href: '/chat', label: 'Chat', icon: MessagesSquare, Badge: UnreadBadge, key: 'c' },
    { section: 'Collaboration', href: '/teams', label: 'Teams', icon: Building2, permission: 'team.read', key: 't' },
    { section: 'Collaboration', href: '/documents', label: 'Documents', icon: Files, key: 'd' },
    { section: 'Collaboration', href: '/knowledge', label: 'Knowledge Base', icon: BookOpen, key: 'n' },
    { section: 'Collaboration', href: '/whiteboards', label: 'Whiteboards', icon: Presentation, key: 'x' },
    { section: 'Collaboration', href: '/notes', label: 'My Notes', icon: NotebookPen, key: 'j' },
    { section: 'Workforce', href: '/reports', label: 'Daily Work Reports', icon: ClipboardPen, key: 'r' },
    {
      section: 'Workforce',
      href: '/requests',
      label: 'Approvals',
      icon: Stamp,
      Badge: RequestsBadge,
      key: 'q',
      viewsOnPage: true,
      views: [
        { href: '/requests', label: 'For me to decide' },
        { href: '/requests?view=mine', label: 'Sent by me' },
        { href: '/requests?view=decided', label: 'Decided by me' },
        { href: '/requests?view=all', label: 'All' },
      ],
    },
    {
      section: 'Workforce',
      href: '/forms',
      label: 'Forms & Surveys',
      icon: FileQuestion,
      Badge: FormsBadge,
      key: 'f',
      viewsOnPage: true,
      views: [
        { href: '/forms', label: 'To answer' },
        { href: '/forms?view=managed', label: 'Made here' },
        { href: '/forms?view=all', label: 'All' },
      ],
    },
    {
      section: 'Workforce',
      href: '/attendance',
      label: 'Attendance & Timesheets',
      icon: Clock,
      key: 'i',
      viewsOnPage: true,
      views: [
        { href: '/attendance', label: 'My attendance' },
        { href: '/attendance?view=timesheet', label: 'My timesheet' },
        { href: '/attendance?view=people', label: 'My people' },
        { href: '/attendance?view=sheets', label: 'Their timesheets' },
      ],
    },
    {
      section: 'Workforce',
      href: '/leave',
      label: 'Leave',
      icon: CalendarOff,
      key: 'v',
      viewsOnPage: true,
      views: [
        { href: '/leave', label: 'My leave' },
        { href: '/leave?view=away', label: 'Who is away' },
        { href: '/leave?view=people', label: 'My people' },
      ],
    },
    {
      section: 'Workforce',
      href: '/goals',
      label: 'Goals & KPIs',
      icon: Target,
      key: 'g',
      viewsOnPage: true,
      views: [
        { href: '/goals', label: 'Mine' },
        { href: '/goals?view=company', label: 'Company' },
        { href: '/goals?view=people', label: 'My people' },
        { href: '/goals?view=reviews', label: 'Reviews' },
        { href: '/goals?view=feedback', label: 'Feedback' },
      ],
    },
    {
      section: 'Workforce',
      href: '/analytics',
      label: 'Reports & Analytics',
      icon: ChartNoAxesColumn,
      permission: 'analytics.view',
      key: 'y',
      viewsOnPage: true,
      views: [
        { href: '/analytics', label: 'Overview' },
        { href: '/analytics?view=build', label: 'Build a report' },
        { href: '/analytics?view=forecast', label: 'Forecast' },
      ],
    },
    { section: 'Workforce', href: '/workload', label: 'Workload', icon: Gauge, key: 'l' },
    { section: 'Workforce', href: '/people', label: 'Employees', icon: Users, permission: 'employee.read', key: 'e' },
    { section: 'Tools', href: '/assistant', label: 'SpotWork AI', icon: Sparkles, key: 'u' },
    { section: 'Tools', href: '/settings', label: 'Settings', icon: Settings },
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
          <span aria-hidden className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-alert px-1 text-center text-xs leading-5 font-bold text-white">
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
      <TaskDrawer>{children}</TaskDrawer>
    </AppShell>
  );
}
