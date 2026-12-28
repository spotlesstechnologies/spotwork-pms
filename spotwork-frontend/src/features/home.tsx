'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CalendarDays, CircleCheckBig, FolderOpen, Layers, RefreshCw, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { companyToday, formatDay, plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/lib/preferences';
import { useCan, useMe } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { Loading } from '@/shared/ui/data';
import { Checkbox } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Avatar, Button } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { groupCount, StatCard, useTaskSummary, WorkStatus } from '@/shared/work/summary';
import { MiniCalendar, SchedulePanel } from '@/shared/work/calendar';
import { MentionsPanel } from '@/shared/work/comments';
import { ComingUp } from '@/shared/work/events';
import { arranged, type Layout, moved, type PanelName, PANELS } from './home-layout';
import { ActionsPanel, ActivityPanel, homeProjects, LinePanel, More, MyTasksPanel, PlacesPanel, ProjectsPanel, projectsHref, type Scope, TeamPanel } from './home-panels';
import { ReportStrip } from './reports';

export function Home() {
  const me = useMe();
  const can = useCan();
  const organisationId = useOrganisationFilter();
  // Someone who answers for the whole company starts with the whole company.
  const mine = usePreferences((s) => s.homeMine) ?? !can('executive.view');
  const setMine = usePreferences((s) => s.setHomeMine);
  const scope: Scope = { mine, organisationId };
  const layout = useQuery({ queryKey: ['home', 'layout'], queryFn: () => api<Layout>('/home/layout'), staleTime: Infinity });
  // The usual arrangement is better than no Home at all.
  const saved = layout.data ?? (layout.isError ? { order: [], hidden: [] } : undefined);
  const mayShow = (name: PanelName) => name !== 'team' || (can('employee.read') && me.memberships.length > 0);

  const tasks = { organisationId, assigneeId: mine ? me.id : undefined };
  const panel: Record<PanelName, () => ReactNode> = {
    projects: () => <ProjectsPanel scope={scope} />,
    status: () => <WorkStatus title="Task Overview" note={mine ? undefined : 'Everyone'} actions={<More href={mine ? '/tasks' : '/tasks?view=all'}>Tasks</More>} scope={tasks} href={(g) => tasksHref(scope, g)} />,
    schedule: () => <SchedulePanel organisationId={organisationId} />,
    calendar: () => <MiniCalendar organisationId={organisationId} mine={mine} />,
    tasks: () => <MyTasksPanel organisationId={organisationId} />,
    activity: () => <ActivityPanel scope={scope} />,
    meetings: () => <ComingUp />,
    actions: () => <ActionsPanel />,
    mentions: () => <MentionsPanel />,
    line: () => <LinePanel />,
    places: () => <PlacesPanel />,
    team: () => <TeamPanel />,
  };
  return (
    <div className="grid gap-3.5">
      <Banner />
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        <ReportStrip phone={Boolean(me.phone)} />
        <WhoseWork mine={mine} onMine={setMine} />
        {saved ? <Customise layout={saved} names={arranged(saved).filter(mayShow)} /> : null}
      </div>
      <Figures scope={scope} />
      {saved ? (
        <div className="grid grid-flow-dense grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.93fr)]">
          {arranged(saved)
            .filter((name) => mayShow(name) && !saved.hidden.includes(name))
            .map((name) => (
              <div key={name} className={cn('min-w-0 [&>section]:h-full', PANELS.find(([n]) => n === name)![2])}>
                {panel[name]()}
              </div>
            ))}
        </div>
      ) : (
        <Loading rows={8} />
      )}
    </div>
  );
}

function Banner() {
  const me = useMe();
  return (
    <section aria-label="Welcome" className="banner flex min-h-28 flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-lg px-4 py-4 shadow-md sm:px-6">
      <div className="flex min-w-0 items-center gap-4">
        <Avatar person={me} className="size-14 bg-[#e9f1ff] text-xl text-[#18449d] ring-4 ring-white/15 max-sm:hidden dark:text-[#18449d]" />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">Welcome, {me.firstName}!</h1>
          <p className="mt-0.5 text-sm">Here’s your work summary for today.</p>
        </div>
      </div>
      <Link href="/calendar" className="flex items-center gap-3 rounded-lg border border-white/25 bg-[#0b2f80]/50 px-3.5 py-2.5 hover:bg-[#0b2f80]/80 max-lg:hidden">
        <CalendarDays aria-hidden className="size-7" />
        <span className="grid leading-snug">
          <strong className="font-semibold">{formatDay(companyToday())}</strong>
          <span className="text-xs">My calendar</span>
        </span>
      </Link>
    </section>
  );
}

function WhoseWork({ mine, onMine }: { mine: boolean; onMine: (mine: boolean) => void }) {
  return (
    <div role="group" aria-label="Whose work" className="flex rounded-md border border-line bg-surface p-0.5 text-sm shadow-card">
      {[true, false].map((value) => (
        <button
          key={String(value)}
          type="button"
          aria-pressed={mine === value}
          onClick={() => onMine(value)}
          className={cn('min-h-7 rounded-md px-2.5 font-medium', mine === value ? 'bg-primary text-on-primary' : 'text-muted hover:text-ink')}
        >
          {value ? 'My work' : 'All I can see'}
        </button>
      ))}
    </div>
  );
}

const tasksHref = ({ mine }: Scope, state: string) => `/tasks?${mine ? '' : 'view=all&'}state=${state}`;

/** Each figure opens the list it counts. */
function Figures({ scope }: { scope: Scope }) {
  const me = useMe();
  const { mine, organisationId } = scope;
  const summary = useTaskSummary({ organisationId, assigneeId: mine ? me.id : undefined });
  const projects = useQuery(homeProjects(scope));
  const s = summary.data;
  const of = (n: number | undefined) => (summary.isError && !s ? null : n);
  return (
    <section aria-label="Figures" className="grid grid-cols-2 gap-3 max-md:*:last:col-span-2 md:grid-cols-3 lg:grid-cols-5">
      <StatCard name={mine ? 'My Tasks' : 'All Tasks'} value={of(s?.total)} href={tasksHref(scope, 'KEPT')} icon={FolderOpen} note={s && `${s.createdLately} new this week`} />
      <StatCard name="Active Projects" value={projects.isError && !projects.data ? null : projects.data?.total} href={projectsHref(scope)} icon={Layers} tone="violet" note={mine ? 'You take part in' : 'You can see'} />
      <StatCard name="In Progress" value={of(groupCount(s, 'IN_PROGRESS'))} href={tasksHref(scope, 'IN_PROGRESS')} icon={RefreshCw} note={s && `${plural(s.dueToday, 'task')} due today`} />
      <StatCard name="Completed" value={of(groupCount(s, 'COMPLETED'))} href={tasksHref(scope, 'COMPLETED')} icon={CircleCheckBig} tone="good" note={s && `${s.completedLately} this week`} />
      <StatCard name="Overdue" value={of(s?.overdue)} href={tasksHref(scope, 'OVERDUE')} icon={TriangleAlert} tone="bad" note={s && (s.overdue ? 'Needs attention' : 'Nothing is late')} />
    </section>
  );
}

function Customise({ layout, names }: { layout: Layout; names: PanelName[] }) {
  const queries = useQueryClient();
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState(names);
  const [hidden, setHidden] = useState(layout.hidden);
  const start = (order: PanelName[], hidden: string[]) => {
    setOrder(order);
    setHidden(hidden);
  };
  const nameOf = (name: PanelName) => PANELS.find(([n]) => n === name)![1];
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        className="h-8.5 border-line shadow-card"
        onClick={() => {
          start(names, layout.hidden);
          setOpen(true);
        }}
      >
        <SlidersHorizontal aria-hidden /> Customise
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Customise the dashboard"
        description="Choose what is shown, and in which order. Only your own dashboard changes."
        submit="Save"
        onSubmit={async () => {
          const saved = await api<Schemas['HomeLayoutDto']>('/home/layout', { method: 'PATCH', body: { order, hidden } });
          queries.setQueryData(['home', 'layout'], saved);
          toast('Your dashboard was changed');
        }}
      >
        <ul aria-label="Panels" className="divide-y divide-line rounded-md border border-line">
          {order.map((name, i) => (
            <li key={name} className="flex items-center gap-1 px-3 py-1">
              <span className="flex-1">
                <Checkbox label={nameOf(name)} checked={!hidden.includes(name)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((h) => h !== name) : [...hidden, name])} />
              </span>
              <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${nameOf(name)} up`} disabled={i === 0} onClick={() => setOrder(moved(order, name, -1))}>
                <ArrowUp aria-hidden />
              </Button>
              <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${nameOf(name)} down`} disabled={i === order.length - 1} onClick={() => setOrder(moved(order, name, 1))}>
                <ArrowDown aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <button type="button" className="w-fit text-sm font-medium text-primary underline" onClick={() => start(arranged({ order: [] }).filter((n) => names.includes(n)), [])}>
          Back to the usual arrangement
        </button>
      </FormDialog>
    </>
  );
}
