'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, LogOut, Menu as MenuIcon, Monitor, Moon, Sun, UserCog } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { cn } from '../lib/cn';
import { fullName } from '../lib/format';
import { type Theme, usePreferences } from '../lib/preferences';
import { useMe, useSession, useSessionActions } from '../lib/session';
import { ErrorState, Loading } from '../ui/data';
import { Avatar, Button } from '../ui/primitives';
import { type Command, GlobalSearch, type RecordLinks } from './search';
import { Help, type Shortcut, useShortcuts } from './shortcuts';
import { type NavItem, openItem, Sidebar } from './sidebar';

export { useOrganisationFilter, useOrganisations } from './organisation';

export interface Actions {
  commands: Command[];
  shortcuts: Shortcut[];
}
export interface ShellConfig {
  nav: NavItem[];
  accountHref: string;
  /** In place of SpotWork, beside the mark. */
  logoName?: string;
  logoSuffix?: string;
  tagline?: string;
  /** What the way back is called above every page, such as "Workspace". Without it there is none. */
  home?: string;
  /** Where that leads, when it is not the first page of all. */
  homeHref?: string;
  /** Beside the account menu, on every page. */
  Header?: ComponentType;
  /** Below the navigation. */
  SidebarExtra?: ComponentType;
  /** What can be done from anywhere, for the search and the keyboard. */
  useActions?: () => Actions;
  /** Where search results open. */
  records: RecordLinks;
  /** Availability: a mark on the person's own picture, and entries in their menu. */
  Presence?: ComponentType;
  PresenceMenu?: ComponentType;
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

const none = (): Actions => ({ commands: [], shortcuts: [] });

function Frame({ config, children }: { config: ShellConfig; children: ReactNode }) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [helping, setHelping] = useState(false);
  const me = useMe();
  const items = config.nav.filter((i) => !i.permission || me.permissions.includes(i.permission));
  const here = openItem(items, usePathname(), useSearchParams());
  // The same function for as long as the page is open, as hooks need.
  const useActions = config.useActions ?? none;
  const actions = useActions();
  const commands: Command[] = [
    ...actions.commands,
    ...items.flatMap((i) => [
      { name: i.label, icon: i.icon, href: i.href },
      ...(i.views ?? []).filter((v) => v.href !== i.href).map((v) => ({ name: `${i.label}: ${v.label}`, icon: i.icon, href: v.href })),
    ]),
  ];
  const shortcuts: Shortcut[] = [
    { keys: '/', name: 'Search', run: () => setSearching(true) },
    { keys: '?', name: 'Show these shortcuts', run: () => setHelping(true) },
    ...actions.shortcuts,
    ...items.flatMap((i) => (i.key ? [{ keys: `g ${i.key}`, name: `Go to ${i.label}`, run: () => router.push(i.href) }] : [])),
  ];
  useShortcuts(shortcuts);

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
      <Sidebar items={items} name={config.logoName} suffix={config.logoSuffix} tagline={config.tagline} Extra={config.SidebarExtra} shown={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="min-w-0 flex-1">
        <header className="on-bar sticky top-0 z-10 flex h-16 items-center gap-2 border-b border-bar-line bg-bar px-3 text-ink sm:gap-3 sm:px-6">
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
          <GlobalSearch commands={commands} links={config.records} open={searching} onOpenChange={setSearching} />
          <div className="flex-1" />
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            {config.Header ? <config.Header /> : null}
            <Help shortcuts={shortcuts} open={helping} onOpenChange={setHelping} />
            <UserMenu config={config} />
          </div>
        </header>
        <main id="content" className="mx-auto max-w-[115rem] px-3.5 pt-4 pb-8 sm:px-6 sm:pt-5">
          {config.home && here && here.href !== (config.homeHref ?? '/') ? (
            <nav aria-label="Breadcrumb" className="mb-2.5 text-xs text-muted">
              <ol className="flex items-center gap-1.5">
                <li>
                  <Link href={config.homeHref ?? '/'} className="hover:text-primary hover:underline">
                    {config.home}
                  </Link>
                </li>
                <li aria-hidden>›</li>
                <li>{here.label}</li>
              </ol>
            </nav>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}

const THEMES: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Match device', icon: Monitor },
];
export const menuItem = 'flex min-h-9 cursor-pointer items-center gap-3 rounded px-3 outline-none data-highlighted:bg-sunken [&_svg]:size-4 [&_svg]:shrink-0';
export const menuBox = 'z-50 rounded-lg border border-line bg-raised p-1.5 shadow-xl';

function UserMenu({ config }: { config: ShellConfig }) {
  const me = useMe();
  const { signOut } = useSessionActions();
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  return (
    <Menu.Root>
      <Menu.Trigger className="flex items-center gap-2.5 rounded-md p-1 text-left hover:bg-sunken sm:pr-2">
        <span className="relative">
          <Avatar person={me} />
          {config.Presence ? <config.Presence /> : null}
        </span>
        <span className="min-w-0 leading-tight max-xl:sr-only">
          <span className="block max-w-44 truncate text-sm font-semibold">{fullName(me)}</span>
          <span className="block max-w-44 truncate text-xs text-muted">{me.jobTitle}</span>
        </span>
        <span className="sr-only">account menu</span>
        <ChevronDown aria-hidden className="size-4 text-muted max-sm:hidden" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className={cn(menuBox, 'w-68')}>
          <div className="px-3 py-2">
            <p className="font-medium">{fullName(me)}</p>
            <p className="truncate text-sm text-muted">{me.email}</p>
          </div>
          {config.PresenceMenu ? <config.PresenceMenu /> : null}
          <Menu.Item asChild className={menuItem}>
            <Link href={config.accountHref}>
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
