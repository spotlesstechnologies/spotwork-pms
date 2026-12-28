'use client';

import { Building2, ChartLine, ChartNoAxesColumn, ClipboardList, Clock, FolderKanban, HeartPulse, KeyRound, ListChecks, Network, ScrollText, ShieldCheck, Sparkles, Stamp, TriangleAlert, UserCog, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { AppShell, type ShellConfig } from '@/shared/shell/app-shell';

/** Later phases add their entry here when the module works, not before. */
const config: ShellConfig = {
  accountHref: '/account',
  logoSuffix: 'Admin',
  records: { project: (p) => `/tasks?projectId=${p.id}`, person: (p) => `/employees/${p.id}` },
  nav: [
    { href: '/overview', label: 'Executive overview', icon: ChartNoAxesColumn, permission: 'executive.view', key: 'o' },
    { href: '/analytics', label: 'Reports and analytics', icon: ChartLine, permission: 'analytics.view', key: 'y' },
    {
      section: 'Work',
      href: '/projects',
      label: 'Projects',
      icon: FolderKanban,
      permission: 'project.read',
      key: 'p',
      views: [
        { href: '/projects', label: 'List' },
        { href: '/projects?view=timeline', label: 'Timeline' },
      ],
    },
    { section: 'Work', href: '/tasks', label: 'Tasks', icon: ListChecks, permission: 'project.read', key: 't' },
    { section: 'Work', href: '/risks', label: 'Risks', icon: TriangleAlert, permission: 'project.read', key: 'i' },
    { section: 'Work', href: '/reports', label: 'Daily reports', icon: ClipboardList, permission: 'report.review', key: 'r' },
    { section: 'Company', href: '/organisations', label: 'Organisations', icon: Network, permission: 'organisation.read' },
    { section: 'Company', href: '/departments', label: 'Departments', icon: Building2, permission: 'department.read', key: 'd' },
    { section: 'Company', href: '/employees', label: 'Employees', icon: Users, permission: 'employee.read', key: 'e' },
    { section: 'Company', href: '/workforce', label: 'Leave and hours', icon: Clock, permission: 'workforce.manage', key: 'l' },
    { section: 'Company', href: '/request-types', label: 'Kinds of request', icon: Stamp, permission: 'request.manage', key: 'q' },
    { section: 'Control', href: '/roles', label: 'Roles', icon: KeyRound, permission: 'role.read' },
    { section: 'Control', href: '/security', label: 'Security', icon: ShieldCheck, permission: 'security.read', key: 's' },
    { section: 'Control', href: '/audit-logs', label: 'Audit log', icon: ScrollText, permission: 'audit.read', key: 'a' },
    { section: 'Control', href: '/assistant', label: 'SpotWork AI', icon: Sparkles, permission: 'integration.manage', key: 'u' },
    { section: 'Control', href: '/system', label: 'System health', icon: HeartPulse, permission: 'system.read' },
    { section: 'You', href: '/account', label: 'My account', icon: UserCog },
  ],
};

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <AppShell config={config}>{children}</AppShell>;
}
