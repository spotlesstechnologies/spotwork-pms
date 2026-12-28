'use client';

import { CircleCheck, Flag, Plus } from 'lucide-react';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { formatDate } from '@/shared/lib/format';
import { EmptyState } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { Progress } from '@/shared/work/project-list';
import { useRefreshWork } from '@/shared/work/task-form';

type Milestone = Schemas['MilestoneDto'];

export function Milestones({ project: p }: { project: Schemas['ProjectDto'] }) {
  const refresh = useRefreshWork();
  const manage = p.canManage && !p.archived;
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await api(`/projects/${p.id}/milestones${path}`, { method, body });
    await refresh();
    toast(done);
  };
  return (
    <Panel
      title="Milestones"
      actions={
        manage ? (
          <FormDialog
            trigger={<><Plus aria-hidden /> Add milestone</>}
            title="Add a milestone"
            description="A date the project works towards. Choose its tasks by editing them."
            submit="Add milestone"
            onSubmit={(v) => save('', 'POST', v, 'Milestone added')}
          >
            <MilestoneFields />
          </FormDialog>
        ) : null
      }
    >
      {p.milestones.length ? (
        <ul className="divide-y divide-line">
          {p.milestones.map((m) => (
            <li key={m.id} className="grid gap-x-6 gap-y-3 px-5 py-4 sm:grid-cols-[1fr_auto]">
              <div className="min-w-0">
                <h3 className="flex items-start gap-2 font-medium">
                  {m.completedAt ? (
                    <CircleCheck aria-hidden className="mt-1 size-4 shrink-0 text-good" />
                  ) : (
                    <Flag aria-hidden className="mt-1 size-4 shrink-0 text-muted" />
                  )}
                  <span className="min-w-0 break-words">{m.name}</span>
                </h3>
                <p className={cn('text-sm', m.overdue ? 'font-semibold text-bad' : 'text-muted')}>
                  {m.completedAt ? `Completed ${formatDate(m.completedAt)}` : `Due ${formatDate(m.dueDate)}${m.overdue ? ' (overdue)' : ''}`}
                </p>
                {m.description ? <p className="mt-2 max-w-prose break-words whitespace-pre-wrap">{m.description}</p> : null}
              </div>
              <div className="grid content-start gap-1">
                <Progress project={m} />
                <Link
                  href={`/projects/${p.id}?view=list&milestone=${m.id}`}
                  className="text-sm font-medium text-primary underline"
                >
                  See tasks<span className="sr-only"> of {m.name}</span>
                </Link>
              </div>
              {manage ? (
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <ConfirmButton
                    trigger={m.completedAt ? 'Reopen' : 'Complete'}
                    label={`${m.completedAt ? 'Reopen' : 'Complete'} ${m.name}`}
                    title={m.completedAt ? `Reopen ${m.name}?` : `Complete ${m.name}?`}
                    description={
                      !m.completedAt && m.openTasks
                        ? 'It still has open tasks. They stay open.'
                        : 'You can change this later.'
                    }
                    confirm={m.completedAt ? 'Reopen milestone' : 'Complete milestone'}
                    tone="primary"
                    onConfirm={() => save(`/${m.id}`, 'PATCH', { completed: !m.completedAt }, m.completedAt ? 'Milestone reopened' : 'Milestone completed')}
                  />
                  <FormDialog
                    trigger="Edit"
                    label={`Edit ${m.name}`}
                    title={`Edit ${m.name}`}
                    submit="Save changes"
                    onSubmit={(v) => save(`/${m.id}`, 'PATCH', v, 'Milestone saved')}
                  >
                    <MilestoneFields milestone={m} />
                  </FormDialog>
                  <ConfirmButton
                    variant="ghost"
                    trigger="Delete"
                    label={`Delete ${m.name}`}
                    title={`Delete ${m.name}?`}
                    description="Its tasks stay in the project, without a milestone."
                    confirm="Delete milestone"
                    onConfirm={() => save(`/${m.id}`, 'DELETE', undefined, 'Milestone deleted')}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No milestones yet.">
          {manage ? 'Add the dates this project works towards.' : 'A project manager can add the dates this project works towards.'}
        </EmptyState>
      )}
    </Panel>
  );
}

function MilestoneFields({ milestone: m }: { milestone?: Milestone }) {
  return (
    <>
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={120} defaultValue={m?.name} />
      </Field>
      <Field label="Due">
        <Input type="date" name="dueDate" required defaultValue={m?.dueDate.slice(0, 10)} />
      </Field>
      <Field label="What must be true by then?">
        <Textarea name="description" maxLength={1000} defaultValue={m?.description} />
      </Field>
    </>
  );
}
