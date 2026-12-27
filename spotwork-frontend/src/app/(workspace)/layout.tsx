'use client';

import { Building2, House, Settings, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { MfaReminder } from '@/shared/account/security';
import { AppShell, type ShellConfig } from '@/shared/shell/app-shell';

/** Later phases add their entry here when the module works, not before. */
const config: ShellConfig = {
  accountHref: '/settings',
  nav: [
    { href: '/', label: 'Home', icon: House },
    { href: '/people', label: 'People', icon: Users, permission: 'employee.read' },
    { href: '/teams', label: 'Teams', icon: Building2, permission: 'team.read' },
    { href: '/settings', label: 'Settings', icon: Settings },
  ],
};

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell config={config}>
      <MfaReminder href="/settings" />
      {children}
    </AppShell>
  );
}
