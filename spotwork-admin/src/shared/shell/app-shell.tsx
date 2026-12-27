'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import { ChevronsLeft, ChevronsRight, LogOut, Menu as MenuIcon, Monitor, Moon, Sun, UserCog, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { fullName } from '../lib/format';
import { type Theme, usePreferences } from '../lib/preferences';
import { useMe, useSession, useSessionActions } from '../lib/session';
import { ErrorState, Loading } from '../ui/data';
import { Select } from '../ui/form';
import { Avatar, Button, Logo } from '../ui/primitives';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown only to people who hold this permission somewhere. */
  permission?: string;
  /** Shown at the end, such as a number of unread messages. */
  Badge?: ComponentType<{ collapsed: boolean }>;
}

export interface ShellConfig {
  nav: NavItem[];
  accountHref: string;
  logoSuffix?: string;
  /** Beside the account menu, on every page. */
  Header?: ComponentType;
}

/** Everything behind sign-in. Children only render with a session. */
export function AppShell({ config, children }: { config: ShellConfig; children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const signedOut = session.data === null;

  useEffect(() => {
    if (!signedOut) return;
    const here = window.location.pathname + window.location.search;
    router.replace(here === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(here)}`);
  }, [signedOut, router]);

  if (session.isError) {
    return (
      <main className="mx-auto max-w-lg p-8">
        <ErrorState error={session.error} onRetry={() => void session.refetch()} />
      </main>
    );
  }
  if (!session.data) return <Loading rows={6} label="Opening SpotWork" />;
  return <Frame config={config}>{children}</Frame>;
}

function Frame({ config, children }: { config: ShellConfig; children: ReactNode }) {
  const collapsed = usePreferences((s) => s.sidebarCollapsed);
  const toggleSidebar = usePreferences((s) => s.toggleSidebar);
  const [mobileOpen, setMobileOpen] = useState(false);
  const me = useMe();
  const items = config.nav.filter((i) => !i.permission || me.permissions.includes(i.permission));

  useEffect(() => {
    if (!mobileOpen) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setMobileOpen(false);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [mobileOpen]);

  return (
    <div className="min-h-dvh lg:flex">
      <a href="#content" className="sr-only z-50 rounded bg-primary px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      {mobileOpen ? <div aria-hidden className="fixed inset-0 z-20 bg-black/45 lg:hidden" onClick={() => setMobileOpen(false)} /> : null}
      <aside
        id="navigation"
        className={cn(
          'fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-nav-line bg-nav text-nav-ink lg:sticky lg:top-0 lg:h-dvh lg:shrink-0',
          mobileOpen ? '' : 'max-lg:hidden',
          collapsed && 'lg:w-17',
        )}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <Link href="/" className={cn('overflow-hidden rounded', collapsed && 'lg:w-7')}>
            <Logo suffix={config.logoSuffix} />
          </Link>
          <button type="button" aria-label="Close navigation" className="p-2 lg:hidden" onClick={() => setMobileOpen(false)}>
            <X className="size-5" />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
          <ul className="grid gap-0.5">
            {items.map((item) => (
              <NavLink key={item.href} item={item} collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
            ))}
          </ul>
        </nav>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-expanded={!collapsed}
          className="hidden h-12 items-center gap-3 border-t border-nav-line px-6 text-sm text-nav-muted hover:text-nav-ink lg:flex"
        >
          {collapsed ? <ChevronsRight className="size-5 shrink-0" /> : <ChevronsLeft className="size-5 shrink-0" />}
          <span className={collapsed ? 'sr-only' : ''}>{collapsed ? 'Expand navigation' : 'Collapse'}</span>
        </button>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
            aria-controls="navigation"
            onClick={() => setMobileOpen(true)}
          >
            <MenuIcon className="size-5" />
          </Button>
          <OrganisationSwitcher />
          <div className="flex-1" />
          {config.Header ? <config.Header /> : null}
          <UserMenu accountHref={config.accountHref} />
        </header>
        <main id="content" className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}

function NavLink({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate: () => void }) {
  const path = usePathname();
  const active = item.href === '/' ? path === '/' : path.startsWith(item.href);
  const Icon = item.icon;
  return (
    <li>
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? item.label : undefined}
        className={cn(
          'relative flex h-10 items-center gap-3 rounded-md px-3 text-nav-muted hover:text-nav-ink',
          active && 'bg-nav-active font-semibold text-nav-ink',
        )}
      >
        <Icon className="size-5 shrink-0" aria-hidden />
        <span className={collapsed ? 'lg:sr-only' : ''}>{item.label}</span>
        {item.Badge ? <item.Badge collapsed={collapsed} /> : null}
      </Link>
    </li>
  );
}

export const useOrganisations = () => {
  const { permissions } = useMe();
  return useQuery({
    queryKey: ['organisations'],
    queryFn: () => api<Schemas['OrganisationDto'][]>('/organisations'),
    enabled: permissions.includes('organisation.read'),
  });
};

/** The chosen organisation, or empty when it is no longer one this person can see. */
export function useOrganisationFilter(): string {
  const id = usePreferences((s) => s.organisationId);
  const { data } = useOrganisations();
  return data?.some((o) => o.id === id && !o.archived) ? id : '';
}

function OrganisationSwitcher() {
  const { data } = useOrganisations();
  const value = useOrganisationFilter();
  const setOrganisation = usePreferences((s) => s.setOrganisation);
  const open = data?.filter((o) => !o.archived) ?? [];
  if (open.length < 2) return <span className="truncate font-medium">{open[0]?.name}</span>;
  return (
    <Select aria-label="Organisation" className="max-w-60" value={value} onChange={(e) => setOrganisation(e.target.value)}>
      <option value="">All organisations</option>
      {open.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </Select>
  );
}

const THEMES: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Match device', icon: Monitor },
];
const menuItem =
  'flex h-9 cursor-pointer items-center gap-3 rounded px-3 outline-none data-highlighted:bg-sunken [&_svg]:size-4';

function UserMenu({ accountHref }: { accountHref: string }) {
  const me = useMe();
  const { signOut } = useSessionActions();
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  return (
    <Menu.Root>
      <Menu.Trigger className="flex items-center gap-2.5 rounded-md p-1 pr-2 hover:bg-sunken">
        <Avatar person={me} />
        <span className="text-sm font-medium max-sm:sr-only">{fullName(me)}</span>
        <span className="sr-only">account menu</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className="z-50 w-64 rounded-lg border border-line bg-raised p-1.5 shadow-xl">
          <div className="px-3 py-2">
            <p className="font-medium">{fullName(me)}</p>
            <p className="truncate text-sm text-muted">{me.email}</p>
          </div>
          <Menu.Item asChild className={menuItem}>
            <Link href={accountHref}>
              <UserCog aria-hidden /> Account and security
            </Link>
          </Menu.Item>
          <Menu.Separator className="my-1.5 h-px bg-line" />
          <Menu.RadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)} aria-label="Appearance">
            {THEMES.map(({ value, label, icon: Icon }) => (
              <Menu.RadioItem key={value} value={value} className={cn(menuItem, 'data-[state=checked]:font-semibold')}>
                <Icon aria-hidden /> {label}
                <Menu.ItemIndicator className="ml-auto text-sm">On</Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
          <Menu.Separator className="my-1.5 h-px bg-line" />
          <Menu.Item className={menuItem} onSelect={() => void signOut()}>
            <LogOut aria-hidden /> Sign out
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
