'use client';

import * as Radix from '@radix-ui/react-dialog';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowRight, FileText, FolderKanban, ListChecks, type LucideIcon, Search as SearchIcon, UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, type ReactNode, useDeferredValue, useEffect, useId, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { fullName } from '../lib/format';
import { useCan } from '../lib/session';

export interface Command {
  name: string;
  detail?: string;
  icon?: LucideIcon;
  href?: string;
  run?: () => void;
}
/** Where a record opens in this application. Leave one out when it has no page here. */
export interface RecordLinks {
  project?: (p: Schemas['ProjectSummaryDto']) => string;
  task?: (t: Schemas['TaskCardDto']) => string;
  person?: (p: Schemas['EmployeeSummaryDto']) => string;
  file?: (f: Schemas['DocumentDto']) => string;
}

/** Asks the same lists as the pages do, so nothing is found here that could not be opened there. */
function useRecords(term: string, links: RecordLinks) {
  const people = useCan()('employee.read');
  const ask = <T,>(what: string, enabled: boolean) => ({
    queryKey: [what, 'found', term],
    queryFn: () => api<T>(`/${what}`, { query: { search: term, pageSize: 5 } }),
    enabled: enabled && term.length > 1,
    placeholderData: keepPreviousData,
  });
  const projects = useQuery(ask<Schemas['ProjectPageDto']>('projects', Boolean(links.project)));
  const tasks = useQuery(ask<Schemas['TaskPageDto']>('tasks', Boolean(links.task)));
  const persons = useQuery(ask<Schemas['EmployeePageDto']>('employees', people && Boolean(links.person)));
  const files = useQuery(ask<Schemas['DocumentPageDto']>('files', Boolean(links.file)));
  const shown = term.length > 1;
  const groups: [string, Command[]][] = shown
    ? [
        ['Projects', (projects.data?.items ?? []).map((p) => ({ name: p.name, detail: `${p.key}, ${p.organisation.name}`, icon: FolderKanban, href: links.project!(p) }))],
        ['Tasks', (tasks.data?.items ?? []).map((t) => ({ name: t.title, detail: `${t.ref}, ${t.status.name}`, icon: ListChecks, href: links.task!(t) }))],
        ['People', (persons.data?.items ?? []).map((p) => ({ name: fullName(p), detail: p.jobTitle, icon: UserRound, href: links.person!(p) }))],
        ['Files', (files.data?.items ?? []).map((f) => ({ name: f.name, detail: f.place, icon: FileText, href: links.file!(f) }))],
      ]
    : [];
  const all = [projects, tasks, persons, files];
  return { groups, busy: all.some((q) => q.isFetching), failed: shown && all.some((q) => q.isError) };
}

export function GlobalSearch({ commands, links, open, onOpenChange }: {
  commands: Command[];
  links: RecordLinks;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  useEffect(() => {
    const press = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(true);
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [onOpenChange]);
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Trigger className="flex h-10 min-w-0 items-center gap-2.5 rounded-md border border-bar-line bg-bar-field px-3 text-left text-muted hover:bg-sunken max-sm:w-10 sm:w-full sm:max-w-xl">
        <SearchIcon aria-hidden className="size-4 shrink-0" />
        <span className="truncate max-sm:sr-only">{links.file ? 'Search projects, tasks, files, people' : 'Search SpotWork'}</span>
        <kbd aria-hidden className="ml-auto rounded border border-bar-line px-1.5 py-0.5 font-sans text-xs max-sm:hidden">
          Ctrl K
        </kbd>
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 bg-black/45" />
        <Radix.Content
          aria-describedby={undefined}
          className="fixed top-[10dvh] left-1/2 z-50 flex max-h-[80dvh] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 flex-col overflow-hidden rounded-lg border border-line bg-raised shadow-xl"
        >
          <Radix.Title className="sr-only">Search SpotWork</Radix.Title>
          <Palette commands={commands} links={links} onDone={() => onOpenChange(false)} />
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

/** Marks the words that matched. */
function Marked({ text, term }: { text: string; term: string }): ReactNode {
  const at = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-bold text-inherit underline decoration-2 underline-offset-2">{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length)}
    </>
  );
}

function Palette({ commands, links, onDone }: { commands: Command[]; links: RecordLinks; onDone: () => void }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState('');
  const term = useDeferredValue(text.trim());
  const [chosen, setChosen] = useState({ term: '', at: 0 });
  const records = useRecords(term, links);
  const groups = [
    ...records.groups,
    ['Go to and do', commands.filter((c) => c.name.toLowerCase().includes(term.toLowerCase()))] as [string, Command[]],
  ].filter(([, items]) => items.length);
  const all = groups.flatMap(([, items]) => items);
  const at = chosen.term === term ? Math.min(chosen.at, all.length - 1) : 0;
  const choose = (c: Command | undefined) => {
    if (!c) return;
    onDone();
    if (c.href) router.push(c.href);
    c.run?.();
  };
  const press = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && all.length) {
      e.preventDefault();
      const next = (at + step + all.length) % all.length;
      setChosen({ term, at: next });
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(all[at]);
    }
  };
  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <SearchIcon aria-hidden className="size-5 shrink-0 text-muted" />
        <input
          role="combobox"
          aria-label="Search"
          aria-expanded={all.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={all.length ? `${id}-${at}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          maxLength={100}
          placeholder={links.file ? 'Projects, tasks, files, people, pages' : 'Projects, tasks, people, pages'}
          className="h-14 w-full bg-transparent text-base outline-none placeholder:text-muted"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={press}
        />
      </div>
      <div id={`${id}-list`} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
        {groups.map(([title, items], g) => {
          const before = groups.slice(0, g).reduce((n, [, x]) => n + x.length, 0);
          return (
            <div key={title} role="group" aria-label={title} className="pb-2">
              <p aria-hidden className="px-3 py-1.5 text-xs font-semibold text-muted">
                {title}
              </p>
              {items.map((c, i) => {
                const n = before + i;
                const Icon = c.icon ?? ArrowRight;
                return (
                  <div
                    key={`${n}${c.name}`}
                    id={`${id}-${n}`}
                    role="option"
                    aria-selected={n === at}
                    className={cn('flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 py-1.5', n === at && 'bg-primary-soft')}
                    onMouseMove={() => (n === at ? undefined : setChosen({ term, at: n }))}
                    onClick={() => choose(c)}
                  >
                    <Icon aria-hidden className="size-4 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      <Marked text={c.name} term={term} />
                    </span>
                    {c.detail ? <span className="truncate text-sm text-muted max-sm:hidden">{c.detail}</span> : null}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <p role="status" className="border-t border-line px-4 py-2.5 text-sm text-muted">
        {records.failed ? 'Some results could not be loaded.' : records.busy ? 'Searching' : all.length ? 'Up and down to choose, Enter to open' : 'Nothing matches.'}
      </p>
    </>
  );
}
