'use client';

import { Building2, ChevronDown, ChevronsLeft, ChevronsRight, type LucideIcon, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { type ComponentType, type ReactNode, useId, useState } from 'react';
import { cn } from '../lib/cn';
import { usePreferences } from '../lib/preferences';
import { useRecent } from '../lib/recent';
import { useMe } from '../lib/session';
import { Select } from '../ui/form';
import { Logo } from '../ui/primitives';
import { useOrganisationFilter, useOrganisations } from './organisation';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown only to people who hold this permission somewhere. */
  permission?: string;
  /** Shown at the end, such as a number of unread messages. */
  Badge?: ComponentType<{ collapsed: boolean }>;
  /** Heading above this item and the ones after it. */
  section?: string;
  /** Views of the same page. Only ones that work. */
  views?: { href: string; label: string }[];
  /** The page itself has links to its views, so they are only offered in the search. */
  viewsOnPage?: boolean;
  /** The letter that goes there after "g". */
  key?: string;
}

/** Which entry the open page belongs to. One for a view, such as "/tasks?view=all", goes before one for the whole page. */
export function openItem(items: NavItem[], path: string, query: URLSearchParams): NavItem | undefined {
  return (
    items.find((i) => i.href.includes('?') && isOpen(i.href, path, query)) ??
    items.find((i) => (i.href === '/' ? path === '/' : path === i.href || path.startsWith(`${i.href}/`)))
  );
}

/** Whether an address such as "/tasks?view=watching" is the one open. */
export function isOpen(href: string, path: string, query: URLSearchParams): boolean {
  const [at, wanted = ''] = href.split('?');
  return at === path && [...new URLSearchParams(wanted)].every(([k, v]) => query.get(k) === v);
}

export function Sidebar({ items, suffix, tagline = 'Enterprise Work Platform', Extra, shown, onClose }: {
  items: NavItem[];
  suffix?: string;
  tagline?: string;
  /** More links below, such as favourites. */
  Extra?: ComponentType;
  /** On a phone, where it covers the page. */
  shown: boolean;
  onClose: () => void;
}) {
  const collapsed = usePreferences((s) => s.sidebarCollapsed);
  const toggle = usePreferences((s) => s.toggleSidebar);
  const recent = useRecent();
  const current = openItem(items, usePathname(), useSearchParams());
  return (
    <aside
      id="navigation"
      className={cn(
        'on-nav fixed inset-y-0 left-0 z-30 flex w-61 flex-col bg-nav text-nav-ink lg:sticky lg:top-0 lg:h-dvh lg:shrink-0',
        shown ? '' : 'max-lg:hidden',
        collapsed && 'lg:w-17',
      )}
    >
      <div className={cn('flex h-19 shrink-0 items-center justify-between px-4.5', collapsed && 'lg:px-3.5')}>
        <Link href="/" className={cn('overflow-hidden rounded-xl', collapsed && 'lg:w-10')}>
          <Logo suffix={suffix} tagline={tagline} />
        </Link>
        <button type="button" aria-label="Close navigation" className="p-2 lg:hidden" onClick={onClose}>
          <X className="size-5" />
        </button>
      </div>
      <OrganisationSwitcher collapsed={collapsed} onExpand={toggle} />
      <div
        className="flex-1 overflow-y-auto px-3 pb-3 [scrollbar-color:#24385a_transparent] [scrollbar-width:thin]"
        onClick={(e) => {
          if (e.target instanceof Element && e.target.closest('a')) onClose();
        }}
      >
        <nav aria-label="Main">
          <ul className="grid gap-0.5">
            {items.map((item, i) => (
              <li key={item.href}>
                {item.section && item.section !== items[i - 1]?.section ? (
                  <p className={cn('px-2.5 pt-3.5 pb-1 text-xs font-bold tracking-widest text-nav-title uppercase', collapsed && 'lg:sr-only')}>{item.section}</p>
                ) : null}
                <NavLink item={item} active={item === current} collapsed={collapsed} />
              </li>
            ))}
          </ul>
        </nav>
        <div className={collapsed ? 'lg:hidden' : ''}>
          {Extra ? <Extra /> : null}
          {recent.length ? (
            <NavGroup title="Recently opened">
              {recent.map((v) => (
                <NavEntry key={v.href} href={v.href}>
                  {v.name}
                </NavEntry>
              ))}
            </NavGroup>
          ) : null}
        </div>
      </div>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={!collapsed}
        className="hidden h-11 shrink-0 items-center gap-3 border-t border-nav-line px-6 text-sm text-nav-muted -outline-offset-2! hover:text-nav-ink lg:flex"
      >
        {collapsed ? <ChevronsRight className="size-5 shrink-0" /> : <ChevronsLeft className="size-5 shrink-0" />}
        <span className={collapsed ? 'sr-only' : ''}>{collapsed ? 'Expand navigation' : 'Collapse'}</span>
      </button>
    </aside>
  );
}

function NavLink({ item, active, collapsed }: { item: NavItem; active: boolean; collapsed: boolean }) {
  const path = usePathname();
  const query = useSearchParams();
  const id = useId();
  const views = item.viewsOnPage ? undefined : item.views;
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? active;
  const Icon = item.icon;
  // Of the views that fit the address, the one that says most about it.
  const view = views?.filter((v) => isOpen(v.href, path, query)).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <>
      <div className="relative">
        <Link
          href={item.href}
          aria-current={active ? (view ? 'true' : 'page') : undefined}
          title={collapsed ? item.label : undefined}
          className={cn(
            'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-nav-muted hover:bg-white/8 hover:text-nav-ink',
            views && 'pr-10',
            active && 'bg-nav-active font-semibold text-nav-ink shadow-sm hover:bg-nav-active',
            active && 'in-data-[app=admin]:before:absolute in-data-[app=admin]:before:inset-y-1.5 in-data-[app=admin]:before:left-0 in-data-[app=admin]:before:w-1 in-data-[app=admin]:before:rounded-full in-data-[app=admin]:before:bg-spot in-data-[app=admin]:[&_svg]:text-spot',
          )}
        >
          <Icon className={cn('size-4.5 shrink-0', !active && 'opacity-80')} aria-hidden />
          <span className={cn('truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
          {item.Badge ? <item.Badge collapsed={collapsed} /> : null}
        </Link>
        {views ? (
          <button
            type="button"
            aria-label={`${item.label} views`}
            aria-expanded={open}
            aria-controls={id}
            className={cn('absolute top-0.5 right-1 flex size-8 items-center justify-center rounded text-nav-muted -outline-offset-2! hover:text-nav-ink', collapsed && 'lg:hidden')}
            onClick={() => setChosen(!open)}
          >
            <ChevronDown aria-hidden className={cn('size-4 transition-transform', open && 'rotate-180')} />
          </button>
        ) : null}
      </div>
      {views ? (
        <ul id={id} hidden={!open} className={cn('my-1 ml-5.5 grid gap-0.5 border-l border-nav-line pl-3 [&[hidden]]:hidden', collapsed && 'lg:hidden')}>
          {views.map((v) => (
            <li key={v.href}>
              <Link
                href={v.href}
                aria-current={v === view ? 'page' : undefined}
                className={cn('flex min-h-8 items-center rounded px-2.5 text-sm text-nav-muted hover:bg-white/8 hover:text-nav-ink', v === view && 'bg-white/10 font-semibold text-nav-ink')}
              >
                {v.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export function NavGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-4 border-t border-nav-line pt-3">
      <h2 id={id} className="px-2.5 pb-1 text-xs font-bold tracking-widest text-nav-title uppercase">
        {title}
      </h2>
      <ul className="grid gap-0.5">{children}</ul>
    </section>
  );
}

export function NavEntry({ href, mark, children }: { href: string; mark?: ReactNode; children: ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex min-h-8 items-center gap-2.5 rounded-md px-3 text-sm text-nav-muted hover:bg-white/8 hover:text-nav-ink">
        {mark}
        <span className="truncate">{children}</span>
      </Link>
    </li>
  );
}

function OrganisationSwitcher({ collapsed, onExpand }: { collapsed: boolean; onExpand: () => void }) {
  const me = useMe();
  const { data } = useOrganisations();
  const value = useOrganisationFilter();
  const setOrganisation = usePreferences((s) => s.setOrganisation);
  const open = data?.filter((o) => !o.archived) ?? [];
  // Many people may not see the list, but know where they work.
  const only = open.length > 1 ? undefined : (open[0]?.name ?? me.memberships[0]?.organisation.name);
  const name = only ?? open.find((o) => o.id === value)?.name ?? 'All organisations';
  if (!open.length && !only) return null;
  return (
    <>
      {collapsed ? (
        <button type="button" title={name} aria-label={only ?? `${name}, choose another`} onClick={onExpand} className="mx-3 mb-1 hidden h-10 items-center rounded-md px-3 text-nav-muted hover:bg-white/8 hover:text-nav-ink lg:flex">
          <Building2 aria-hidden className="size-5" />
        </button>
      ) : null}
      <div className={cn('shrink-0 px-3 pb-2', collapsed && 'lg:hidden')}>
        {only ? (
          <p className="flex h-10 items-center gap-3 rounded-md border border-nav-line px-3 text-sm font-medium">
            <Building2 aria-hidden className="size-4 shrink-0 text-nav-muted" />
            <span className="truncate">{name}</span>
          </p>
        ) : (
          <Select aria-label="Organisation" className="text-sm font-medium" value={value} onChange={(e) => setOrganisation(e.target.value)}>
            <option value="">All organisations</option>
            {open.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        )}
      </div>
    </>
  );
}
