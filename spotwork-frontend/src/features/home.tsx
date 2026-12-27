'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CalendarClock, CircleCheckBig, FolderKanban, ListChecks, LoaderCircle, SlidersHorizontal } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { companyToday, formatDay, plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/lib/preferences';
import { useCan, useMe } from '@/shared/lib/session';
import { weekNumber } from '@/shared/lib/share';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { Loading } from '@/shared/ui/data';
import { Checkbox } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { groupCount, StatCard, useTaskSummary, WorkStatus } from '@/shared/work/summary';
import { MiniCalendar } from './calendar';
import { MentionsPanel } from './comments';
import { ComingUp } from './events';
import { arranged, type Layout, moved, type PanelName, PANELS } from './home-layout';
import { ActionsPanel, ActivityPanel, homeProjects, LinePanel, MyTasksPanel, PlacesPanel, ProjectsPanel, projectsHref, type Scope, TeamPanel } from './home-panels';
import { ReportStrip } from './reports';

const greeting = (hour = new Date().getHours()) => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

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
    status: () => <WorkStatus title="Tasks by status" note={mine ? 'Mine' : 'Everyone'} scope={tasks} href={(g) => tasksHref(scope, g)} />,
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
    <div className="grid gap-5">
      <Banner
        mine={mine}
        onMine={setMine}
        customise={saved ? <Customise layout={saved} names={arranged(saved).filter(mayShow)} /> : null}
      />
      <ReportStrip phone={Boolean(me.phone)} />
      <Figures scope={scope} />
      {saved ? (
        <div className="grid grid-flow-dense grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12">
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

function Banner({ mine, onMine, customise }: { mine: boolean; onMine: (mine: boolean) => void; customise: ReactNode }) {
  const me = useMe();
  const today = companyToday();
  const organisationId = useOrganisationFilter();
  const chosen = useOrganisations().data?.find((o) => o.id === organisationId)?.name;
  const place = chosen ?? me.memberships[0]?.organisation.name;
  return (
    <section aria-label="Welcome" className="banner flex flex-wrap items-end justify-between gap-x-8 gap-y-5 rounded-lg px-6 py-6 sm:px-7">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">
          {greeting()}, {me.firstName}
        </h1>
        <p className="mt-1">{[me.jobTitle, place].filter(Boolean).join(', ')}</p>
        <p className="mt-3 text-sm">
          {formatDay(today)}. Week {weekNumber(today)}, quarter {Math.ceil(Number(today.slice(5, 7)) / 3)}.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Whose work" className="flex rounded-md border border-white/45 bg-black/20 p-0.5 text-sm">
          {[true, false].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={mine === value}
              onClick={() => onMine(value)}
              className={cn('min-h-8 rounded px-3 font-medium', mine === value ? 'bg-white text-[#0f172a]' : 'hover:bg-white/10')}
            >
              {value ? 'My work' : 'All I can see'}
            </button>
          ))}
        </div>
        {customise}
      </div>
    </section>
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
    <section aria-label="Figures" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
      <StatCard name="Open projects" value={projects.isError && !projects.data ? null : projects.data?.total} href={projectsHref(scope)} icon={FolderKanban} tone="violet" note={mine ? 'That you take part in' : 'That you can see'} />
      <StatCard name="Tasks" value={of(s?.total)} href={tasksHref(scope, 'KEPT')} icon={ListChecks} note={s && `${s.createdLately} added in the last 7 days`} />
      <StatCard name="Completed" value={of(groupCount(s, 'COMPLETED'))} href={tasksHref(scope, 'COMPLETED')} icon={CircleCheckBig} tone="good" note={s && `${s.completedLately} in the last 7 days, ${s.completedBefore} the week before`} />
      <StatCard name="In progress" value={of(groupCount(s, 'IN_PROGRESS'))} href={tasksHref(scope, 'IN_PROGRESS')} icon={LoaderCircle} tone="warn" note={s && `${plural(s.dueToday, 'task')} due today`} />
      <StatCard name="Overdue" value={of(s?.overdue)} href={tasksHref(scope, 'OVERDUE')} icon={CalendarClock} tone="bad" note={s && (s.overdue ? 'Past the day they were due' : 'Nothing is late')} />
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
        className="border border-white/45 bg-black/20 text-white hover:bg-white/10"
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
        title="Customise Home"
        description="Choose what is shown, and in which order. Only your own Home changes."
        submit="Save"
        onSubmit={async () => {
          const saved = await api<Schemas['HomeLayoutDto']>('/home/layout', { method: 'PATCH', body: { order, hidden } });
          queries.setQueryData(['home', 'layout'], saved);
          toast('Home was changed');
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
