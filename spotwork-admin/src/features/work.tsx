'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState } from '@/shared/ui/data';
import { PageHeader } from '@/shared/ui/primitives';
import { type Health, ProjectList, type ProjectState } from '@/shared/work/project-list';
import { PortfolioTimeline, ViewSwitch } from '@/shared/work/timeline';
import { RiskList, type RiskRating } from '@/shared/work/risk-list';
import { TaskList } from '@/shared/work/task-list';
import type { TaskState } from '@/shared/work/task-states';
import { DeliveryByOrganisation, Figures } from './delivery';

const VIEWS = [{ name: 'List', href: '/projects' }, { name: 'Timeline', href: '/projects?view=timeline' }];

export function Projects({ state, health, timeline }: { state?: ProjectState; health?: Health; timeline?: boolean }) {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Projects" description="Every project you oversee. Choose one to see its tasks. Changes are made in the workspace." actions={<ViewSwitch views={VIEWS} current={timeline ? 'Timeline' : 'List'} />} />
      <div className="grid gap-6">
        <Figures />
        <DeliveryByOrganisation />
        {timeline ? <PortfolioTimeline organisationId={organisationId} href={(p) => `/tasks?projectId=${p.id}`} /> : <ProjectList
          key={`${state}|${health}`}
          organisationId={organisationId}
          href={(p) => `/tasks?projectId=${p.id}`}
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
      <PageHeader title="Risks" description="What could go wrong in the projects you oversee, most serious first. Changes are made in the workspace." />
      <RiskList key={level} scope={{ organisationId }} initialLevel={level} empty="No open risks are recorded here." />
    </>
  );
}

export function Tasks({ state, projectId }: { state?: TaskState; projectId?: string }) {
  const organisationId = useOrganisationFilter();
  const project = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api<Schemas['ProjectDto']>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });
  return (
    <>
      <PageHeader
        title={projectId ? (project.data?.name ?? 'Tasks') : 'Tasks'}
        description={projectId ? 'Tasks in this project.' : 'Tasks across every project you oversee, soonest due first.'}
      />
      <TaskList
        key={`${state}|${projectId}`}
        scope={projectId ? { projectId } : { organisationId }}
        initialState={state}
        caption="Tasks"
        hideProject={Boolean(projectId)}
      />
    </>
  );
}
