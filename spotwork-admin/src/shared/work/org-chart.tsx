'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useMemo, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { fullName, plural } from '../lib/format';
import { useMe } from '../lib/session';
import { useOrganisationFilter } from '../shell/app-shell';
import { EmptyState, QueryView } from '../ui/data';
import { Input } from '../ui/form';
import { Avatar, Badge, Button, OrgName, Panel } from '../ui/primitives';
import { above, type ChartNode, chartTree } from './org-chart-tree';

type Person = Schemas['ChartPersonDto'];
type Node = ChartNode<Person>;

/** Who reports to whom, from the reporting lines in people's profiles. */
export function OrgChart({ personHref }: { personHref: (id: string) => string }) {
  const organisationId = useOrganisationFilter();
  const chart = useQuery({ queryKey: ['employees', 'chart', { organisationId }], queryFn: () => api<Schemas['OrgChartDto']>('/employees/chart', { query: { organisationId } }) });
  return (
    <QueryView query={chart} rows={8}>
      {({ items }) => (items.length ? <Chart key={organisationId} people={items} personHref={personHref} /> : <EmptyState title="There is nobody to show." />)}
    </QueryView>
  );
}

function Chart({ people, personHref }: { people: Person[]; personHref: (id: string) => string }) {
  const me = useMe().id;
  const tree = useMemo(() => chartTree(people), [people]);
  // The top two levels, and the way to oneself.
  const [open, setOpen] = useState(() => new Set([...tree.map((n) => n.person.id), ...above(people, me)]));
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim().toLowerCase());
  const found = useMemo(() => {
    const matches = people.filter((p) => `${fullName(p)} ${p.jobTitle} ${p.department ?? ''}`.toLowerCase().includes(term)).map((p) => p.id);
    return { matches: new Set(matches), shown: new Set(matches.flatMap((id) => [id, ...above(people, id)])) };
  }, [people, term]);
  const toggle = (id: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const branch = (nodes: Node[], top: boolean) => {
    const shown = term ? nodes.filter((n) => found.shown.has(n.person.id)) : nodes;
    return (
      <ul aria-label={top ? 'Organisation chart' : undefined} className={cn('grid gap-2', !top && 'mt-2 ml-4 border-l-2 border-line pl-4 sm:ml-7 sm:pl-6')}>
        {shown.map((n) => {
          const p = n.person;
          const isOpen = term ? n.reports.some((r) => found.shown.has(r.person.id)) : open.has(p.id);
          const Arrow = isOpen ? ChevronDown : ChevronRight;
          return (
            <li key={p.id} className={cn(!top && 'relative before:absolute before:top-8 before:-left-4 before:h-0.5 before:w-4 before:bg-line sm:before:-left-6 sm:before:w-6')}>
              <div className={cn('flex w-full max-w-xl items-center gap-3 rounded-lg border bg-surface p-3 shadow-card', term && found.matches.has(p.id) ? 'border-primary' : 'border-line')}>
                <Avatar person={p} tinted />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2">
                    <Link href={personHref(p.id)} className="font-semibold hover:text-primary hover:underline">{fullName(p)}</Link>
                    {p.id === me ? <Badge tone="primary">You</Badge> : null}
                  </p>
                  <p className="text-sm">{p.jobTitle}</p>
                  <p className="flex flex-wrap gap-x-2 text-xs text-muted">
                    <OrgName org={p.organisation} /> {p.department}
                  </p>
                </div>
                {n.reports.length && !term ? (
                  <Button size="sm" variant="ghost" aria-expanded={isOpen} aria-label={`${plural(n.reports.length, 'person', 'people')} who report to ${fullName(p)}`} onClick={() => toggle(p.id)}>
                    {n.reports.length} <Arrow aria-hidden />
                  </Button>
                ) : null}
              </div>
              {isOpen ? branch(n.reports, false) : null}
            </li>
          );
        })}
      </ul>
    );
  };
  return (
    <Panel
      title="Who reports to whom"
      note={plural(people.length, 'person', 'people')}
      actions={
        <>
          <Input type="search" aria-label="Find in the chart" placeholder="Name, job title or department" className="h-9 w-60" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button size="sm" variant="secondary" disabled={Boolean(term)} onClick={() => setOpen(new Set(people.map((p) => p.id)))}>Open all</Button>
          <Button size="sm" variant="secondary" disabled={Boolean(term)} onClick={() => setOpen(new Set())}>Close all</Button>
        </>
      }
    >
      <div className="overflow-x-auto bg-canvas p-4">
        {term && !found.matches.size ? <EmptyState title="Nobody matches." /> : branch(tree, true)}
      </div>
    </Panel>
  );
}
