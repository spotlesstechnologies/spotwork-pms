'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, plural } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { Badge, buttonStyles, PageHeader, Panel } from '@/shared/ui/primitives';
import { ProjectTile, tileColour } from '@/shared/work/project-list';
import { timeLeft } from './sprint-math';

/** Running and planned sprints of every project. Planning happens in the project, where its backlog is. */
export function AllSprints() {
  const organisationId = useOrganisationFilter();
  const sprints = useQuery({
    // Refreshed with the other sprint queries when tasks change.
    queryKey: ['sprint', 'all', { organisationId }],
    queryFn: () => api<Schemas['SprintListDto']>('/projects/sprints', { query: { organisationId } }),
  });
  return (
    <>
      <PageHeader title="Sprints" description="What each project is working towards now, and what is planned next." />
      <QueryView query={sprints} rows={6}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="Sprints" className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {items.map((s) => (
                <li key={s.id}>
                  <SprintCard sprint={s} />
                </li>
              ))}
            </ul>
          ) : (
            <Panel>
              <EmptyState title="No sprint is running or planned.">A project manager can plan one under Sprints in their project.</EmptyState>
            </Panel>
          )
        }
      </QueryView>
    </>
  );
}

function SprintCard({ sprint: s }: { sprint: Schemas['ProjectSprintDto'] }) {
  const running = s.state === 'ACTIVE';
  const share = s.totalTasks ? Math.round((s.doneTasks / s.totalTasks) * 100) : 0;
  return (
    <article className="flex h-full min-w-0 flex-col rounded-lg border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-2.5">
        <ProjectTile project={s.project} />
        <Link href={`/projects/${s.project.id}`} className="mr-auto min-w-0 truncate text-sm text-muted hover:underline">
          {s.project.name}
        </Link>
        <Badge tone={running ? 'primary' : 'neutral'}>{running ? 'Running' : 'Planned'}</Badge>
      </div>
      <h2 className="mt-3 text-base font-semibold tracking-tight">{s.name}</h2>
      <p className="mt-0.5 text-xs text-muted">
        {formatDate(s.startDate)} to {formatDate(s.endDate)}
        {running ? `. ${timeLeft(s.endDate, companyToday())}` : ''}
      </p>
      <p className="mt-2.5 mb-4 line-clamp-3 text-sm break-words">{s.goal || <span className="text-muted">No goal was written down.</span>}</p>
      <div className="mt-auto">
        {running ? (
          <>
            <p className="flex justify-between gap-2 text-sm">
              <span className="text-muted">
                {s.doneTasks} of {plural(s.totalTasks, 'task')} done
              </span>
              <strong className="font-semibold tabular-nums">{share}%</strong>
            </p>
            <span aria-hidden className="mt-2 block h-2 overflow-hidden rounded-full bg-sunken">
              <span className="block h-full rounded-full" style={{ width: `${share}%`, backgroundColor: tileColour(s.project) }} />
            </span>
          </>
        ) : (
          <p className="text-sm text-muted">
            {plural(s.totalTasks, 'task')}, {plural(s.totalPoints, 'point')}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
          <Link href={`/projects/${s.project.id}?view=sprints`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
            Open plan<span className="sr-only"> of {s.name}, {s.project.name}</span>
          </Link>
          {running ? (
            <Link href={`/projects/${s.project.id}?view=board&sprint=${s.id}`} className={buttonStyles({ size: 'sm' })}>
              Sprint board<span className="sr-only"> of {s.name}, {s.project.name}</span>
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
