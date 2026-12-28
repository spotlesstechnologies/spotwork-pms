'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName, label } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState } from '@/shared/ui/data';
import { Button, buttonStyles, PageHeader } from '@/shared/ui/primitives';
import { NewProject } from '@/shared/work/new-project';
import { type Health, ProjectList, type ProjectState } from '@/shared/work/project-list';
import { PortfolioTimeline, ViewSwitch } from '@/shared/work/timeline';
import { RiskList, type RiskRating } from '@/shared/work/risk-list';
import { TaskList } from '@/shared/work/task-list';
import type { TaskState } from '@/shared/work/task-states';
import { startNew } from './create';
import { everyPage, ExportButton } from './export';
import { useWorkFilters, WorkFilters } from './work-filters';

const VIEWS = [{ name: 'List', href: '/projects' }, { name: 'Timeline', href: '/projects?view=timeline' }];

export function Projects({ state, health, timeline }: { state?: ProjectState; health?: Health; timeline?: boolean }) {
  const { organisationId, departmentId } = useWorkFilters();
  const mayCreate = useCan()('project.create');
  return (
    <>
      <PageHeader title="Projects & Portfolio" description="Every project you oversee, with its lead, progress and health." actions={<><ViewSwitch views={VIEWS} current={timeline ? 'Timeline' : 'List'} />{mayCreate ? <NewProject /> : null}</>} />
      <div className="grid gap-4">
        {timeline ? null : <WorkFilters />}
        {timeline ? <PortfolioTimeline organisationId={organisationId} href={(p) => `/projects/${p.id}`} /> : <ProjectList
          cards
          key={`${state}|${health}`}
          organisationId={organisationId}
          departmentId={departmentId}
          href={(p) => `/projects/${p.id}`}
          initialState={state}
          initialHealth={health}
          empty={<EmptyState title="There are no open projects here." />}
        />}
      </div>
    </>
  );
}

export function Risks({ level }: { level?: RiskRating }) {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Risk Register" description="What could go wrong in the projects you oversee, most serious first." actions={<Button onClick={() => startNew('risk')}>Register risk</Button>} />
      <RiskList key={level} scope={{ organisationId }} initialLevel={level} empty="No open risks are recorded here." actions={(r) => <Link href={`/projects/${r.project.id}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Open project<span className="sr-only"> {r.project.name}, {r.title}</span></Link>} />
    </>
  );
}

export function Tasks({ state, projectId }: { state?: TaskState; projectId?: string }) {
  const { organisationId, departmentId, due } = useWorkFilters();
  const scope = projectId ? { projectId } : { organisationId, departmentId, due };
  const project = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api<Schemas['ProjectDto']>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });
  return (
    <>
      <PageHeader
        title={projectId ? (project.data?.name ?? 'All Tasks') : 'All Tasks'}
        description={projectId ? 'Tasks in this project.' : 'Tasks across every project you oversee, soonest due first.'}
        actions={
          <>
            <ExportButton
              name="tasks"
              head={['Reference', 'Task', 'Project', 'Assigned to', 'Priority', 'Status', 'Due', 'Overdue']}
              rows={async () =>
                (await everyPage<Schemas['TaskCardDto']>('/tasks', scope)).map((t) => [
                  t.ref,
                  t.title,
                  t.project.name,
                  t.assignees.map(fullName).join(', '),
                  label(t.priority),
                  t.status.name,
                  t.dueDate && formatDate(t.dueDate),
                  t.overdue ? 'Yes' : 'No',
                ])
              }
            />
            <Button onClick={() => startNew('task')}>Assign task</Button>
          </>
        }
      />
      <div className="grid gap-4">
        {projectId ? null : <WorkFilters tasks />}
        <TaskList key={`${state}|${projectId}`} scope={scope} initialState={state} caption="Tasks" hideProject={Boolean(projectId)} linked />
      </div>
    </>
  );
}
