'use client';

import { useQuery } from '@tanstack/react-query';
import { Activity, Building2, CalendarClock, CalendarDays, ChartNoAxesColumn, CircleCheckBig, ClipboardList, Clock, FolderKanban, Goal, Landmark, type LucideIcon, Settings2, Sparkles, TriangleAlert, Users } from 'lucide-react';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { companyToday, formatDay, fullName } from '@/shared/lib/format';
import { useCan, useMe } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { Avatar, buttonStyles, Panel } from '@/shared/ui/primitives';
import { ActivityItems, workActivity } from '@/shared/work/activity';
import { ComingUp } from '@/shared/work/events';
import { groupCount, StatCard, useTaskSummary, WorkStatus } from '@/shared/work/summary';
import { BusinessUnits, more, somePeople } from './companies';
import { useDelivery } from './delivery';

export const useExecutive = () =>
  useQuery({ queryKey: ['executive-overview'], queryFn: () => api<Schemas['ExecutiveOverviewDto']>('/executive/overview') });

/** The figures of the whole group, or of the company chosen in the navigation. */
export function Overview() {
  const organisationId = useOrganisationFilter();
  const overview = useExecutive();
  return (
    <div className="grid grid-cols-1 gap-3.5">
      <Banner />
      <QueryView query={overview} rows={8}>
        {(o) => (
          <>
            <Figures overview={o} />
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] [&>section]:h-full">
              <Revenue />
              <WorkStatus title="Tasks by Status" actions={<Link href="/tasks" className={more}>View tasks <span aria-hidden>→</span></Link>} scope={{ organisationId }} href={(g) => `/tasks?state=${g}`} />
              <Latest organisationId={organisationId} />
              <BusinessUnits />
              <Team overview={o} />
              <ComingUp />
            </div>
            <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <KeyReports />
              <Assistant />
            </div>
          </>
        )}
      </QueryView>
    </div>
  );
}

function Banner() {
  const me = useMe();
  return (
    <section aria-label="Welcome" className="banner flex min-h-28 flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-lg px-4 py-4 shadow-md sm:px-6">
      <div className="flex min-w-0 items-center gap-4">
        <Avatar person={me} className="size-14 bg-[#f9e6b5] text-xl text-[#73520b] ring-4 ring-white/15 max-sm:hidden dark:text-[#73520b]" />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">Welcome, {me.firstName}</h1>
          <p className="mt-0.5 text-sm">{me.jobTitle}. Business overview for the whole group.</p>
        </div>
      </div>
      <Link href="/calendar" className="flex items-center gap-3 rounded-lg border border-white/25 bg-[#101f3d] px-3.5 py-2.5 hover:bg-[#1b2c52] max-lg:hidden">
        <CalendarDays aria-hidden className="size-7 text-gold" />
        <span className="grid leading-snug">
          <strong className="font-semibold">{formatDay(companyToday())}</strong>
          <span className="text-xs">Executive calendar</span>
        </span>
      </Link>
    </section>
  );
}

function Figures({ overview: o }: { overview: Schemas['ExecutiveOverviewDto'] }) {
  const organisationId = useOrganisationFilter();
  const delivery = useDelivery();
  const summary = useTaskSummary({ organisationId });
  const d = delivery.isError && !delivery.data ? null : delivery.data;
  const done = summary.isError && !summary.data ? null : groupCount(summary.data, 'COMPLETED');
  const people = organisationId ? (o.byOrganisation.find((x) => x.id === organisationId)?.people ?? null) : o.people;
  return (
    <section aria-label="Figures" className="grid grid-cols-2 gap-3 max-md:*:last:col-span-2 md:grid-cols-3 xl:grid-cols-5">
      {/* No finance system supplies this yet, and no estimate may stand in for it. */}
      <StatCard name="Group revenue" value={null} href="/finance" icon={Landmark} tone="warn" note="No verified source" />
      <StatCard name="Open projects" value={d && d.openProjects} href="/projects?state=OPEN" icon={FolderKanban} />
      <StatCard name="Completed tasks" value={done} href="/tasks?state=COMPLETED" icon={CircleCheckBig} tone="good" note={summary.data && `${summary.data.completedLately} this week`} />
      <StatCard name="Employees" value={people} href="/employees" icon={Users} note={`${o.joinedLast30Days} new in 30 days`} />
      <StatCard name="Overdue tasks" value={d && d.overdueTasks} href="/tasks?state=OVERDUE" icon={CalendarClock} tone="bad" note={d ? (d.overdueTasks ? 'Needs review' : 'Nothing is late') : undefined} />
    </section>
  );
}

function Revenue() {
  return (
    <Panel className="flex flex-col" title="Group Revenue Trend" icon={ChartNoAxesColumn} actions={<Link href="/finance" className={more}>Finance <span aria-hidden>→</span></Link>}>
      <div className="grid flex-1 p-4">
        <NoFinance />
      </div>
    </Panel>
  );
}

export function NoFinance() {
  return (
    <div className="grid min-h-46 place-content-center justify-items-center rounded-md border border-dashed border-line bg-canvas p-5 text-center">
      <span className="flex size-10 items-center justify-center rounded-xl bg-warn-soft text-warn">
        <Landmark aria-hidden className="size-5" />
      </span>
      <p className="mt-2.5 font-semibold">Financial data is not connected</p>
      <p className="mt-1 max-w-xs text-sm text-muted">Revenue, expenses and cash flow appear here once a verified accounting source supplies them.</p>
    </div>
  );
}

function Latest({ organisationId }: { organisationId: string }) {
  const activity = useQuery(workActivity({ organisationId, pageSize: 4 }));
  const audit = useCan()('audit.read');
  return (
    <Panel title="Recent Activities" icon={Activity} actions={audit ? <Link href="/audit-logs" className={more}>Audit log <span aria-hidden>→</span></Link> : null}>
      <QueryView query={activity} rows={4}>
        {({ items }) => (items.length ? <ActivityItems items={items} linked /> : <EmptyState title="Nothing has happened yet." />)}
      </QueryView>
    </Panel>
  );
}

function Team({ overview: o }: { overview: Schemas['ExecutiveOverviewDto'] }) {
  const today = companyToday();
  const organisationId = useOrganisationFilter();
  const people = useQuery(somePeople(organisationId, 7));
  const away = useQuery({ queryKey: ['leave', 'away', today, today], queryFn: () => api<Schemas['AwayListDto']>('/leave/away', { query: { from: today, to: today } }) });
  const active = o.byStatus.find((s) => s.status === 'ACTIVE')?.count ?? 0;
  const figures: [name: string, value: number | undefined, tone: string][] = [
    ['Employees', o.people, ''],
    ['Active', active, 'text-good'],
    ['Away today', away.data?.total, 'text-warn'],
  ];
  return (
    <Panel title="Team Overview" icon={Users} note="Whole group" actions={<Link href="/employees" className={more}>Workforce <span aria-hidden>→</span></Link>}>
      <div className="p-4">
        <dl className="flex justify-between gap-3 pt-1 pb-4">
          {figures.map(([name, value, tone]) => (
            <div key={name} className="flex flex-col-reverse">
              <dt className="text-xs text-muted">{name}</dt>
              <dd className={cn('text-2xl leading-tight font-bold tabular-nums', tone)}>{value ?? '–'}</dd>
            </div>
          ))}
        </dl>
        {people.data?.items.length ? (
          <ul aria-label="Some of them" className="flex flex-wrap gap-1.5 border-t border-line pt-4">
            {people.data.items.map((p) => (
              <li key={p.id}>
                <Link href={`/employees/${p.id}`} title={fullName(p)} className="block rounded-full">
                  <Avatar person={p} tinted />
                  <span className="sr-only">{fullName(p)}</span>
                </Link>
              </li>
            ))}
            {people.data.total > people.data.items.length ? (
              <li>
                <Link href="/employees" className="inline-flex size-9 items-center justify-center rounded-full bg-sunken text-xs font-bold">
                  +{people.data.total - people.data.items.length}
                  <span className="sr-only"> more</span>
                </Link>
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>
    </Panel>
  );
}

function KeyReports() {
  const can = useCan();
  const all: [may: boolean, name: string, href: string, icon: LucideIcon, look: string][] = [
    [can('project.read'), 'Operations', '/operations', Activity, 'bg-good-soft text-good'],
    [can('workforce.manage'), 'Attendance', '/workforce?view=attendance', Clock, 'bg-primary-soft text-primary dark:text-ink'],
    [can('executive.view'), 'Finance', '/finance', Landmark, 'bg-warn-soft text-warn'],
    [can('project.read'), 'Project status', '/projects', FolderKanban, 'bg-violet-soft text-violet'],
    [can('report.review'), 'Daily reports', '/reports', ClipboardList, 'bg-good-soft text-good'],
    [true, 'Performance', '/goals', Goal, 'bg-violet-soft text-violet'],
    [can('project.read'), 'Risks', '/risks', TriangleAlert, 'bg-bad-soft text-bad'],
    [can('organisation.read'), 'Companies', '/organisations', Building2, 'bg-sunken text-ink'],
  ];
  return (
    <Panel title="Key Reports" icon={ChartNoAxesColumn}>
      <ul className="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-4">
        {all.filter(([may]) => may).map(([, name, href, Icon, look]) => (
          <li key={name}>
            <Link href={href} className={cn('flex h-full min-h-19 flex-col items-center justify-center gap-2 rounded-lg p-2 text-center text-xs font-semibold hover:brightness-97', look)}>
              <Icon aria-hidden className="size-6" /> {name}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const AI_STATES: Record<Schemas['AiState'], string> = {
  READY: 'It is on. Staff can ask it about what they may open themselves.',
  OFF: 'It is turned off, so nobody can ask it anything.',
  NO_KEY: 'No AI service is connected yet.',
};

function Assistant() {
  const can = useCan();
  const status = useQuery({ queryKey: ['ai', 'status'], queryFn: () => api<Schemas['AiStatusDto']>('/ai/status') });
  return (
    <section aria-label="SpotWork AI" className="rounded-lg border border-gold bg-[linear-gradient(110deg,#101e36,#1f2638_60%,#47391e)] p-4 text-white [--focus:var(--spot)]">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Sparkles aria-hidden className="size-4.5 text-gold" /> SpotWork AI
      </h2>
      <p className="mt-2 text-sm">{status.data ? AI_STATES[status.data.state] : status.isError ? 'Its state could not be read.' : 'Checking…'}</p>
      {can('integration.manage') ? (
        <Link href="/assistant" className={cn(buttonStyles({ variant: 'gold', size: 'sm' }), 'mt-3.5')}>
          <Settings2 aria-hidden /> Manage SpotWork AI
        </Link>
      ) : null}
    </section>
  );
}
