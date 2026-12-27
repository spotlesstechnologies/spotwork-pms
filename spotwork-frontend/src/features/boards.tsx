'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { buttonStyles, PageHeader, Panel } from '@/shared/ui/primitives';
import { Board } from './board';
import { useProject } from './project';
import { NewTask } from './task-form';

/** Every project has its own steps, so there is one board at a time, of the project chosen. */
export function Boards({ projectId }: { projectId?: string }) {
  const organisationId = useOrganisationFilter();
  const projects = useQuery({
    queryKey: ['projects', 'boards', { organisationId }],
    queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { state: 'OPEN', organisationId, pageSize: 100 } }),
  });
  const id = projectId ?? projects.data?.items[0]?.id;
  return (
    <>
      <PageHeader title="Boards" description="Drag tasks between the steps of a project, or open a card to change it." actions={id ? <BoardActions id={id} /> : null} />
      <QueryView query={projects} rows={6}>
        {({ items }) =>
          id ? (
            <div className="grid grid-cols-1 gap-4">
              <nav aria-label="Projects" className="flex flex-wrap gap-2">
                {items.map((p) => (
                  <Link
                    key={p.id}
                    href={`/boards?project=${p.id}`}
                    aria-current={p.id === id ? 'page' : undefined}
                    className={cn(buttonStyles({ variant: p.id === id ? 'primary' : 'secondary', size: 'sm' }), p.id === id || 'border-line')}
                  >
                    {p.name}
                  </Link>
                ))}
              </nav>
              <OneBoard key={id} id={id} />
            </div>
          ) : (
            <Panel>
              <EmptyState title="You are not in any open project here.">A project manager can add you to one.</EmptyState>
            </Panel>
          )
        }
      </QueryView>
    </>
  );
}

function BoardActions({ id }: { id: string }) {
  const project = useProject(id).data;
  return (
    <>
      <Link href={`/projects/${id}`} className={buttonStyles({ variant: 'secondary' })}>
        Open project
      </Link>
      {project?.canContribute ? <NewTask project={project} /> : null}
    </>
  );
}

const OneBoard = ({ id }: { id: string }) => <QueryView query={useProject(id)}>{(p) => <Board project={p} />}</QueryView>;
