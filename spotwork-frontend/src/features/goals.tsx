'use client';

import { CircleCheck, PackageCheck, Package, Plus, Target } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { formatDate, plural } from '@/shared/lib/format';
import { EmptyState } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { Progress } from '@/shared/work/project-list';
import { useRefreshWork } from '@/shared/work/task-form';

type Project = Schemas['ProjectDto'];
type Epic = Schemas['EpicDto'];
type Release = Schemas['ReleaseDto'];
type Save = (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => Promise<void>;

export function Goals({ project: p }: { project: Project }) {
  const refresh = useRefreshWork();
  const manage = p.canManage && !p.archived;
  const save: Save = async (path, method, body, done) => {
    await api(`/projects/${p.id}${path}`, { method, body });
    await refresh();
    toast(done);
  };
  return (
    <div className="grid gap-6">
      <Epics project={p} manage={manage} save={save} />
      <Releases project={p} manage={manage} save={save} />
    </div>
  );
}

/** One epic or release: its name and state, its progress, and what a manager can do. */
function Goal({ icon, name, state, bad, text, progress, href, children }: {
  icon: ReactNode;
  name: string;
  state?: string;
  bad?: boolean;
  text: string;
  progress: Epic | Release;
  href: string;
  children: ReactNode;
}) {
  return (
    <li className="grid gap-x-6 gap-y-3 px-5 py-4 sm:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <h3 className="flex items-start gap-2 font-medium [&>svg]:mt-1 [&>svg]:size-4 [&>svg]:shrink-0">
          {icon}
          <span className="min-w-0 break-words">{name}</span>
        </h3>
        {state ? <p className={cn('text-sm', bad ? 'font-semibold text-bad' : 'text-muted')}>{state}</p> : null}
        {text ? <p className="mt-2 max-w-prose break-words whitespace-pre-wrap">{text}</p> : null}
      </div>
      <div className="grid content-start gap-1">
        <Progress project={progress} />
        <Link href={href} className="text-sm font-medium text-primary underline">
          See tasks<span className="sr-only"> of {name}</span>
        </Link>
      </div>
      {children ? <div className="flex flex-wrap gap-2 sm:col-span-2">{children}</div> : null}
    </li>
  );
}

function Epics({ project: p, manage, save }: { project: Project; manage: boolean; save: Save }) {
  return (
    <Panel
      title="Epics"
      actions={
        manage ? (
          <FormDialog
            trigger={<><Plus aria-hidden /> Add epic</>}
            title="Add an epic"
            description="A goal too large for one task. Choose its tasks by editing them."
            submit="Add epic"
            onSubmit={(v) => save('/epics', 'POST', v, 'Epic added')}
          >
            <EpicFields />
          </FormDialog>
        ) : null
      }
    >
      {p.epics.length ? (
        <ul aria-label="Epics" className="divide-y divide-line">
          {p.epics.map((e) => (
            <Goal
              key={e.id}
              icon={e.completedAt ? <CircleCheck aria-hidden className="text-good" /> : <Target aria-hidden className="text-muted" />}
              name={e.name}
              state={e.completedAt ? `Completed ${formatDate(e.completedAt)}` : undefined}
              text={e.description}
              progress={e}
              href={`/projects/${p.id}?view=list&epic=${e.id}`}
            >
              {manage ? (
                <>
                  <ConfirmButton
                    trigger={e.completedAt ? 'Reopen' : 'Complete'}
                    label={`${e.completedAt ? 'Reopen' : 'Complete'} ${e.name}`}
                    title={e.completedAt ? `Reopen ${e.name}?` : `Complete ${e.name}?`}
                    description={!e.completedAt && e.openTasks ? 'It still has open tasks. They stay open.' : 'You can change this later.'}
                    confirm={e.completedAt ? 'Reopen epic' : 'Complete epic'}
                    tone="primary"
                    onConfirm={() => save(`/epics/${e.id}`, 'PATCH', { completed: !e.completedAt }, e.completedAt ? 'Epic reopened' : 'Epic completed')}
                  />
                  <FormDialog trigger="Edit" label={`Edit ${e.name}`} title={`Edit ${e.name}`} submit="Save changes" onSubmit={(v) => save(`/epics/${e.id}`, 'PATCH', v, 'Epic saved')}>
                    <EpicFields epic={e} />
                  </FormDialog>
                  <ConfirmButton
                    variant="ghost"
                    trigger="Delete"
                    label={`Delete ${e.name}`}
                    title={`Delete ${e.name}?`}
                    description="Its tasks stay in the project, without an epic."
                    confirm="Delete epic"
                    onConfirm={() => save(`/epics/${e.id}`, 'DELETE', undefined, 'Epic deleted')}
                  />
                </>
              ) : null}
            </Goal>
          ))}
        </ul>
      ) : (
        <EmptyState title="No epics yet.">An epic groups the tasks behind one large goal, across sprints and milestones.</EmptyState>
      )}
    </Panel>
  );
}

function EpicFields({ epic: e }: { epic?: Epic }) {
  return (
    <>
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={120} defaultValue={e?.name} />
      </Field>
      <Field label="What will be different when it is done?">
        <Textarea name="description" maxLength={2000} defaultValue={e?.description} />
      </Field>
    </>
  );
}

function Releases({ project: p, manage, save }: { project: Project; manage: boolean; save: Save }) {
  const change = (v: Record<string, string>) => ({ ...v, targetDate: v.targetDate || null });
  const stateOf = (r: Release) => {
    if (r.releasedAt) return `Released ${formatDate(r.releasedAt)}`;
    return r.targetDate ? `Planned for ${formatDate(r.targetDate)}${r.overdue ? ' (overdue)' : ''}` : 'No date yet';
  };
  return (
    <Panel
      title="Releases"
      actions={
        manage ? (
          <FormDialog
            trigger={<><Plus aria-hidden /> Add release</>}
            title="Add a release"
            description="A version that reaches the people who use it. Choose its tasks by editing them."
            submit="Add release"
            onSubmit={(v) => save('/releases', 'POST', change(v), 'Release added')}
          >
            <ReleaseFields />
          </FormDialog>
        ) : null
      }
    >
      {p.releases.length ? (
        <ul aria-label="Releases" className="divide-y divide-line">
          {p.releases.map((r) => (
            <Goal
              key={r.id}
              icon={r.releasedAt ? <PackageCheck aria-hidden className="text-good" /> : <Package aria-hidden className="text-muted" />}
              name={r.name}
              state={stateOf(r)}
              bad={r.overdue}
              text={r.notes}
              progress={r}
              href={`/projects/${p.id}?view=list&release=${r.id}`}
            >
              {manage ? (
                <>
                  {r.releasedAt ? null : <Publish release={r} others={p.releases.filter((x) => x.id !== r.id && !x.releasedAt)} save={save} />}
                  <FormDialog
                    trigger={r.releasedAt ? 'Edit notes' : 'Edit'}
                    label={r.releasedAt ? `Edit notes of ${r.name}` : `Edit ${r.name}`}
                    title={r.releasedAt ? `Notes of ${r.name}` : `Edit ${r.name}`}
                    submit="Save changes"
                    onSubmit={(v) => save(`/releases/${r.id}`, 'PATCH', r.releasedAt ? v : change(v), 'Release saved')}
                  >
                    <ReleaseFields release={r} />
                  </FormDialog>
                  {r.releasedAt ? null : (
                    <ConfirmButton
                      variant="ghost"
                      trigger="Delete"
                      label={`Delete ${r.name}`}
                      title={`Delete ${r.name}?`}
                      description="Its tasks stay in the project, without a release."
                      confirm="Delete release"
                      onConfirm={() => save(`/releases/${r.id}`, 'DELETE', undefined, 'Release deleted')}
                    />
                  )}
                </>
              ) : null}
            </Goal>
          ))}
        </ul>
      ) : (
        <EmptyState title="No releases yet.">A release records what went out together, and when.</EmptyState>
      )}
    </Panel>
  );
}

function ReleaseFields({ release: r }: { release?: Release }) {
  return (
    <>
      {r?.releasedAt ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" hint="Such as 2.4">
            <Input name="name" required maxLength={60} defaultValue={r?.name} />
          </Field>
          <Field label="Planned for">
            <Input type="date" name="targetDate" defaultValue={r?.targetDate?.slice(0, 10)} />
          </Field>
        </div>
      )}
      <Field label="Release notes" hint="What changes for the people who use it">
        <Textarea name="notes" maxLength={10000} rows={5} defaultValue={r?.notes} />
      </Field>
    </>
  );
}

function Publish({ release: r, others, save }: { release: Release; others: Release[]; save: Save }) {
  return (
    <FormDialog
      trigger="Release"
      label={`Release ${r.name}`}
      title={`Release ${r.name}?`}
      description={`Records that ${plural(r.doneTasks, 'finished task')} went out today. This cannot be undone, and does not publish anything by itself.`}
      submit="Mark as released"
      onSubmit={(v) => save(`/releases/${r.id}/publish`, 'POST', { moveToReleaseId: v.moveToReleaseId || null }, `${r.name} released`)}
    >
      {r.openTasks ? (
        <Field label={`Move ${plural(r.openTasks, 'open task')} to`}>
          <Select name="moveToReleaseId" defaultValue={others[0]?.id ?? ''}>
            {others.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
            <option value="">No release</option>
          </Select>
        </Field>
      ) : null}
    </FormDialog>
  );
}
