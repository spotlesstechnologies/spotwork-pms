'use client';

import { Activity, Building2, CalendarClock, CalendarDays, ChartLine, ClipboardList, Clock, Columns3, FolderKanban, Goal, HeartHandshake, HeartPulse, House, KeyRound, Landmark, Laptop, ListChecks, MessagesSquare, Network, Plug, ScrollText, Settings, ShieldCheck, Sparkles, Stamp, TriangleAlert, UserCheck, Users, Video, Workflow, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { GroupCompanies } from '@/features/companies';
import { CreateDialogs, CreateMenu, useCreations } from '@/features/create';
import { STAFF_ONLY } from '@/features/staff-only';
import { StaffStepsBadge } from '@/shared/work/staff-checklists';
import { LiveUpdates, MessagesLink, UnreadBadge } from '@/shared/chat/live-updates';
import { Presence, PresenceMenu } from '@/shared/chat/presence';
import { AppShell, type ShellConfig } from '@/shared/shell/app-shell';
import { NotificationBell } from '@/shared/work/notifications';
import { RequestsBadge } from '@/shared/work/requests';
import { TaskDrawer } from '@/shared/work/task-drawer';

/**
 * In the order of the owner's executive prototype. Finance is there at the
 * owner's wish, and says itself that nothing is connected.
 */
const config: ShellConfig = {
  accountHref: '/settings',
  logoName: 'Spotless',
  tagline: 'Technologies Ltd',
  home: 'Executive workspace',
  homeHref: '/overview',
  Header,
  SidebarExtra: GroupCompanies,
  Presence,
  PresenceMenu,
  useActions,
  records: { project: (p) => `/projects/${p.id}`, task: (t) => `/tasks/${t.ref}`, person: (p) => `/employees/${p.id}` },
  nav: [
    { section: 'Executive', href: '/overview', label: 'Executive Dashboard', icon: House, permission: 'executive.view', key: 'o' },
    { section: 'Executive', href: '/organisations', label: 'Organisations & Brands', icon: Network, permission: 'organisation.read' },
    {
      section: 'Executive',
      href: '/projects',
      label: 'Projects & Portfolio',
      icon: FolderKanban,
      permission: 'project.read',
      key: 'p',
      views: [
        { href: '/projects', label: 'List' },
        { href: '/projects?view=timeline', label: 'Timeline' },
      ],
    },
    { section: 'Executive', href: '/operations', label: 'Operations Command', icon: Activity, permission: 'project.read', key: 'c' },
    { section: 'Executive', href: '/employees', label: 'Teams & Employees', icon: Users, permission: 'employee.read', key: 'e' },
    { section: 'Executive', href: '/goals', label: 'Performance & KPIs', icon: Goal, key: 'g' },
    { section: 'Executive', href: '/finance', label: 'Finance & Revenue', icon: Landmark, permission: 'executive.view' },
    { section: 'Executive', href: '/analytics', label: 'Reports & Analytics', icon: ChartLine, permission: 'analytics.view', key: 'y' },
    { section: 'Executive', href: '/requests', label: 'Approvals & Requests', icon: Stamp, Badge: RequestsBadge, key: 'q' },
    { section: 'Executive', href: '/risks', label: 'Risk Register', icon: TriangleAlert, permission: 'project.read', key: 'i' },
    { section: 'Work management', href: '/tasks', label: 'All Tasks', icon: ListChecks, permission: 'project.read', key: 't' },
    { section: 'Work management', href: '/boards', label: 'Workflow Boards', icon: Columns3, permission: 'project.read', key: 'b' },
    { section: 'Work management', href: '/reports', label: 'Daily Work Reports', icon: ClipboardList, permission: 'report.review', key: 'r' },
    { section: 'Work management', href: '/workforce', label: 'Attendance & Leave', icon: Clock, permission: 'workforce.manage', key: 'l' },
    { section: 'Work management', href: '/shifts', label: 'Shift Planning', icon: CalendarClock, permission: 'workforce.manage' },
    { section: 'Work management', href: '/checklists', label: 'Joining & Leaving', icon: UserCheck, permission: 'employee.manage', key: 'j', Badge: StaffStepsBadge },
    { section: 'Work management', href: '/hr-cases', label: 'HR Cases', icon: HeartHandshake, permission: 'hr_case.manage' },
    { section: 'Work management', href: '/equipment', label: 'Equipment', icon: Laptop, permission: 'equipment.manage' },
    { section: 'Work management', href: '/departments', label: 'Departments & Teams', icon: Building2, permission: 'department.read', key: 'd' },
    { section: 'Work management', href: '/chat', label: 'Chat & Calls', icon: MessagesSquare, Badge: UnreadBadge, key: 'h' },
    { section: 'Work management', href: '/meetings', label: 'Meetings', icon: Video, key: 'm' },
    { section: 'Work management', href: '/calendar', label: 'Calendar', icon: CalendarDays, key: 'k' },
    { section: 'Administration', href: '/roles', label: 'Roles & Permissions', icon: KeyRound, permission: 'role.read' },
    { section: 'Administration', href: '/request-types', label: 'Approval Workflows', icon: Workflow, permission: 'request.manage' },
    { section: 'Administration', href: '/automations', label: 'Automation Centre', icon: Zap, permission: 'project.manage', key: 'w' },
    { section: 'Administration', href: '/integrations', label: 'Integrations', icon: Plug, permission: 'integration.manage', key: 'n' },
    { section: 'Administration', href: '/security', label: 'Security', icon: ShieldCheck, permission: 'security.read', key: 's' },
    { section: 'Administration', href: '/audit-logs', label: 'Audit Log', icon: ScrollText, permission: 'audit.read', key: 'a' },
    { section: 'Administration', href: '/system', label: 'System Health', icon: HeartPulse, permission: 'system.read' },
    { section: 'Administration', href: '/assistant', label: 'SpotWork AI', icon: Sparkles, permission: 'integration.manage', key: 'u' },
    { section: 'Administration', href: '/settings', label: 'Settings', icon: Settings },
  ],
};

function useActions() {
  const creations = useCreations();
  return {
    commands: creations.map(({ name, icon, start }) => ({ name, icon, run: start })),
    shortcuts: creations.map(({ name, keys, start }) => ({ keys, name, run: start })),
  };
}

function Header() {
  return (
    <>
      <CreateMenu />
      <MessagesLink />
      <NotificationBell staffOnly={STAFF_ONLY} />
    </>
  );
}

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell config={config}>
      <LiveUpdates />
      <CreateDialogs />
      <TaskDrawer>{children}</TaskDrawer>
    </AppShell>
  );
}
