'use client';

import Link from 'next/link';
import { formatDate, fullName, label } from '@/shared/lib/format';
import { useVisit } from '@/shared/lib/recent';
import { useCan } from '@/shared/lib/session';
import { QueryView } from '@/shared/ui/data';
import { Avatar, Badge, buttonStyles, OrgName, PageHeader, Panel, statusTone } from '@/shared/ui/primitives';
import { EditProject } from '@/shared/work/edit-project';
import { ProjectBar, shareDone } from '@/shared/work/project-list';
import { ProjectMembers } from '@/shared/work/project-members';
import { Risks } from '@/shared/work/project-risks';
import { NewTask } from '@/shared/work/task-form';
import { TaskList } from '@/shared/work/task-list';
import { useProject } from '@/shared/work/use-project';

export function Project({ id }: { id: string }) {
  const project = useProject(id);
  const people = useCan()('employee.read');
  useVisit(`/projects/${id}`, project.data?.name);
  return (
    <QueryView query={project}>
      {(p) => {
        const share = shareDone(p);
        return (
          <>
            <PageHeader
              title={p.name}
              description={
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>{p.key}</span>
                  <OrgName org={p.organisation} />
                  {p.departmentName ? <span>{p.departmentName}</span> : null}
                  <span>{label(p.status)}</span>
                  {p.archived ? <Badge>Archived</Badge> : null}
                </span>
              }
              actions={
                <>
                  <Link href={`/boards?project=${p.id}`} className={buttonStyles({ variant: 'secondary' })}>
                    Project board
                  </Link>
                  {p.canManage && !p.archived ? <EditProject project={p} /> : null}
                  {p.canContribute ? <NewTask project={p} trigger="Assign task" /> : null}
                </>
              }
            />
            <div className="grid grid-cols-1 gap-3.5">
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
                <Panel title="Project health">
                  <div className="p-4">
                    <p className="text-2xl font-bold tabular-nums">{share === null ? 'No tasks yet' : `${share}%`}</p>
                    <ProjectBar project={p} className="my-3" />
                    <p className="mb-3 text-sm text-muted">
                      {p.doneTasks} of {p.openTasks + p.doneTasks} tasks done, {p.overdueTasks} overdue
                    </p>
                    <Badge tone={statusTone(p.health)}>{label(p.health)}</Badge>
                  </div>
                </Panel>
                <Panel title="Accountable lead">
                  <div className="grid gap-4 p-4 text-sm">
                    {p.owner ? (
                      <div className="flex items-center gap-3">
                        <Avatar person={p.owner} tinted />
                        <div className="min-w-0">
                          {people ? <Link href={`/employees/${p.owner.id}`} className="font-semibold text-primary underline">{fullName(p.owner)}</Link> : <span className="font-semibold">{fullName(p.owner)}</span>}
                          <p className="text-xs text-muted">{p.owner.jobTitle}</p>
                        </div>
                      </div>
                    ) : (
                      <p>Nobody</p>
                    )}
                    <p>
                      <span className="block text-xs text-muted">Target date</span>
                      {p.dueDate ? formatDate(p.dueDate) : 'Not set'}
                    </p>
                  </div>
                </Panel>
                <Panel title="Scope">
                  <p className="max-h-52 overflow-y-auto p-4 text-sm break-words whitespace-pre-wrap" tabIndex={0} role="group" aria-label="Scope">
                    {p.description || 'Nothing was written yet.'}
                  </p>
                </Panel>
              </div>
              <TaskList scope={{ projectId: p.id }} caption="Tasks" hideProject linked />
              <ProjectMembers project={p} />
              <Risks project={p} />
            </div>
          </>
        );
      }}
    </QueryView>
  );
}
