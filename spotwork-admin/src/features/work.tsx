'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState } from '@/shared/ui/data';
import { PageHeader } from '@/shared/ui/primitives';
import { type Health, ProjectList, type ProjectState } from '@/shared/work/project-list';
import { TaskList, type TaskState } from '@/shared/work/task-list';
import { Delivery } from './delivery';

export function Projects({ state, health }: { state?: ProjectState; health?: Health }) {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Projects" description="Every project you oversee. Choose one to see its tasks. Changes are made in the workspace." />
      <div className="grid gap-6">
        <Delivery />
        <ProjectList
          key={`${state}|${health}`}
          organisationId={organisationId}
          href={(p) => `/tasks?projectId=${p.id}`}
          initialState={state}
          initialHealth={health}
          empty={<EmptyState title="There are no open projects here." />}
        />
      </div>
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
