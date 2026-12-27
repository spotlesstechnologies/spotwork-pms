'use client';

import { Building2, ChartNoAxesColumn, ClipboardList, FolderKanban, HeartPulse, KeyRound, ListChecks, Network, ScrollText, ShieldCheck, TriangleAlert, UserCog, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { AppShell, type ShellConfig } from '@/shared/shell/app-shell';

/** Later phases add their entry here when the module works, not before. */
const config: ShellConfig = {
  accountHref: '/account',
  logoSuffix: 'Admin',
  nav: [
    { href: '/overview', label: 'Executive overview', icon: ChartNoAxesColumn, permission: 'executive.view' },
    { href: '/projects', label: 'Projects', icon: FolderKanban, permission: 'project.read' },
    { href: '/tasks', label: 'Tasks', icon: ListChecks, permission: 'project.read' },
    { href: '/risks', label: 'Risks', icon: TriangleAlert, permission: 'project.read' },
    { href: '/reports', label: 'Daily reports', icon: ClipboardList, permission: 'report.review' },
    { href: '/organisations', label: 'Organisations', icon: Network, permission: 'organisation.read' },
    { href: '/departments', label: 'Departments', icon: Building2, permission: 'department.read' },
    { href: '/employees', label: 'Employees', icon: Users, permission: 'employee.read' },
    { href: '/roles', label: 'Roles', icon: KeyRound, permission: 'role.read' },
    { href: '/security', label: 'Security', icon: ShieldCheck, permission: 'security.read' },
    { href: '/audit-logs', label: 'Audit log', icon: ScrollText, permission: 'audit.read' },
    { href: '/system', label: 'System health', icon: HeartPulse, permission: 'system.read' },
    { href: '/account', label: 'My account', icon: UserCog },
  ],
};

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <AppShell config={config}>{children}</AppShell>;
}
