'use client';

import { Building2, ChartNoAxesColumn, ClipboardList, FolderKanban, HeartPulse, KeyRound, ListChecks, Network, ScrollText, ShieldCheck, UserCog, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { AuthCard } from '@/shared/account/auth-card';
import { MfaSetup } from '@/shared/account/security';
import { useSessionActions } from '@/shared/lib/session';
import { AppShell, type ShellConfig } from '@/shared/shell/app-shell';
import { Button } from '@/shared/ui/primitives';

/** Later phases add their entry here when the module works, not before. */
const config: ShellConfig = {
  accountHref: '/account',
  logoSuffix: 'Admin',
  nav: [
    { href: '/overview', label: 'Executive overview', icon: ChartNoAxesColumn, permission: 'executive.view' },
    { href: '/projects', label: 'Projects', icon: FolderKanban, permission: 'project.read' },
    { href: '/tasks', label: 'Tasks', icon: ListChecks, permission: 'project.read' },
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
  return (
    <AppShell config={config} gate={(me) => (me.mfaSetupRequired ? <MfaGate /> : null)}>
      {children}
    </AppShell>
  );
}

function MfaGate() {
  const { signOut } = useSessionActions();
  return (
    <AuthCard
      suffix="Admin"
      title="Set up multi-factor authentication"
      description="Everyone with administrative access must confirm sign-in with an authenticator app."
    >
      <MfaSetup />
      <Button variant="ghost" className="mt-6" onClick={() => void signOut()}>
        Sign out
      </Button>
    </AuthCard>
  );
}
