'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { plural } from '@/shared/lib/format';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button, Notice, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { useRefreshWork } from '@/shared/work/task-form';
import { add, CATEGORIES, type Draft, type DraftStatus, recategorise, remove, rename, reorder, sameOutcome, setMove, toBody, toDraft } from './workflow-draft';

type Project = Schemas['ProjectDto'];
const meaning = (c: Schemas['StatusCategory']) => CATEGORIES.find(([key]) => key === c)![1];

/** On the project's About page. */
export function WorkflowPanel({ project: p }: { project: Project }) {
  return (
    <Panel
      title="Workflow"
      actions={
        <Link href={`/projects/${p.id}?view=workflow`} className="text-sm font-medium text-primary underline">
          {p.canManage && !p.archived ? 'Change workflow' : 'See workflow'}
        </Link>
      }
    >
      <p className="p-5">{p.statuses.map((s) => s.name).join(', ')}</p>
    </Panel>
  );
}

export function Workflow({ project: p }: { project: Project }) {
  const queries = useQueryClient();
  const refresh = useRefreshWork();
  /** Null until something is changed, so that until then the page follows the saved workflow. */
  const [changed, setChanged] = useState<Draft | null>(null);
  const draft = changed ?? toDraft(p);
  const manage = p.canManage && !p.archived;
  const save = useMutation({
    mutationFn: () => api<Project>(`/projects/${p.id}/workflow`, { method: 'POST', body: toBody(draft) }),
    onSuccess: async (saved) => {
      queries.setQueryData(['project', p.id], saved);
      setChanged(null);
      toast('Workflow saved');
      await refresh();
    },
  });
  const change = (next: Draft) => {
    save.reset();
    setChanged(next);
  };

  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  return (
    <Panel
      title="Workflow"
      actions={manage ? <AddStatus draft={draft} onAdd={change} /> : null}
    >
      <p className="max-w-prose px-5 pt-5 text-muted">
        {manage
          ? 'Each status is a column on the board, in this order. For each, choose where its tasks may move next. Nothing changes until you save.'
          : 'Each status is a column on the board. A project manager can change them.'}
      </p>
      <ol className="mt-4 divide-y divide-line border-t border-line">
        {draft.statuses.map((s, i) => (
          <li key={s.key} className="grid gap-3 px-5 py-4">
            {manage ? (
              <EditStatus status={s} first={i === 0} draft={draft} saved={p.statuses.find((x) => x.id === s.key)} onChange={change} />
            ) : (
              <div>
                <h3 className="font-medium">{s.name}</h3>
                <p className="text-sm text-muted">{meaning(s.category)}</p>
                <p className="mt-1 text-sm">{nextNames(draft, s)}</p>
              </div>
            )}
          </li>
        ))}
      </ol>
      {manage ? (
        <div className="sticky bottom-0 grid gap-3 rounded-b-lg border-t border-line bg-surface px-5 py-4">
          <FormError error={save.error} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <p role="status" className="mr-auto text-sm text-muted">
              {changed ? 'You have changes that are not saved.' : ''}
            </p>
            <Button variant="secondary" disabled={!changed || save.isPending} onClick={() => { save.reset(); setChanged(null); void refresh(); }}>
              Discard changes
            </Button>
            <Button disabled={!changed} busy={save.isPending} onClick={() => save.mutate()}>
              Save workflow
            </Button>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

const nextNames = (d: Draft, s: DraftStatus) => {
  const names = d.statuses.filter((x) => s.next.includes(x.key)).map((x) => x.name);
  return names.length ? `Can move to ${names.join(', ')}` : 'Tasks stay here';
};

function EditStatus({ status: s, first, draft, saved, onChange }: {
  status: DraftStatus;
  first: boolean;
  draft: Draft;
  saved?: Schemas['WorkflowStatusDto'];
  onChange: (draft: Draft) => void;
}) {
  const last = draft.statuses.at(-1) === s;
  const name = s.name || 'this status';
  const others = draft.statuses.filter((x) => x.key !== s.key);
  const deleting = { trigger: 'Delete', label: `Delete ${name}`, title: `Delete ${name}?`, variant: 'ghost' } as const;
  return (
    <>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_12rem_auto]">
        <Field label="Name">
          <Input value={s.name} maxLength={40} onChange={(e) => onChange(rename(draft, s.key, e.target.value))} />
        </Field>
        <Field label="Meaning">
          <Select value={s.category} onChange={(e) => onChange(recategorise(draft, s.key, e.target.value as DraftStatus['category']))}>
            {CATEGORIES.filter(([c]) => !saved || sameOutcome(c, saved.category)).map(([c, text]) => (
              <option key={c} value={c}>
                {text}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label={`Move ${name} earlier`} disabled={first} onClick={() => onChange(reorder(draft, s.key, -1))}>
            <ArrowUp aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Move ${name} later`} disabled={last} onClick={() => onChange(reorder(draft, s.key, 1))}>
            <ArrowDown aria-hidden />
          </Button>
          {s.tasks ? (
            <FormDialog
              {...deleting}
              description={`It has ${plural(s.tasks, 'task')}, finished ones included. They move when you save.`}
              submit="Delete status"
              onSubmit={({ to }) => {
                if (!to) throw new Error('Add another status with the same meaning first.');
                onChange(remove(draft, s.key, to));
              }}
            >
              <Field label="Move its tasks to">
                <Select name="to">
                  {others.filter((x) => sameOutcome(x.category, s.category)).map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </FormDialog>
          ) : (
            <ConfirmButton
              {...deleting}
              description="It has no tasks. It goes when you save."
              confirm="Delete status"
              onConfirm={() => onChange(remove(draft, s.key))}
            />
          )}
        </div>
      </div>
      <details>
        <summary className="cursor-pointer text-sm">
          <span className="underline">{nextNames(draft, s)}</span>
        </summary>
        <fieldset className="mt-2">
          <legend className="sr-only">Where tasks in {name} can move</legend>
          <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((x) => (
              <Checkbox
                key={x.key}
                label={x.name || 'Unnamed status'}
                checked={s.next.includes(x.key)}
                onChange={(e) => onChange(setMove(draft, s.key, x.key, e.target.checked))}
              />
            ))}
          </div>
        </fieldset>
      </details>
    </>
  );
}

function AddStatus({ draft, onAdd }: { draft: Draft; onAdd: (draft: Draft) => void }) {
  if (draft.statuses.length >= 20) return <Notice>A workflow can have 20 statuses.</Notice>;
  return (
    <FormDialog
      trigger={<><Plus aria-hidden /> Add status</>}
      title="Add a status"
      description="Tasks can move to it from any open status. You can narrow that afterwards."
      submit="Add status"
      onSubmit={({ name = '', category }) => {
        if (draft.statuses.some((s) => s.name.trim().toLowerCase() === name.toLowerCase())) throw new Error('This workflow already has a status with that name.');
        onAdd(add(draft, `new-${crypto.randomUUID().slice(0, 8)}`, name, category as DraftStatus['category']));
      }}
    >
      <Field label="Name">
        <Input name="name" required maxLength={40} />
      </Field>
      <Field label="Meaning" hint="Decides how its tasks count in progress, sprints and overdue work.">
        <Select name="category" defaultValue="ACTIVE">
          {CATEGORIES.map(([c, text]) => (
            <option key={c} value={c}>
              {text}
            </option>
          ))}
        </Select>
      </Field>
    </FormDialog>
  );
}
