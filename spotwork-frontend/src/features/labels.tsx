'use client';

import { Plus } from 'lucide-react';
import { api, type Schemas } from '@/shared/lib/api';
import { EmptyState } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Panel, Spot } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { LABEL_COLOURS } from '@/shared/work/task-list';
import { useRefreshWork } from '@/shared/work/task-form';

export function LabelsPanel({ project: p }: { project: Schemas['ProjectDto'] }) {
  const refresh = useRefreshWork();
  const manage = p.canManage && !p.archived;
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await api(`/projects/${p.id}/labels${path}`, { method, body });
    await refresh();
    toast(done);
  };
  return (
    <Panel
      title="Labels"
      actions={
        manage ? (
          <FormDialog
            trigger={<><Plus aria-hidden /> Add label</>}
            title="Add a label"
            submit="Add label"
            onSubmit={(v) => save('', 'POST', v, 'Label added')}
          >
            <LabelFields />
          </FormDialog>
        ) : null
      }
    >
      {p.labels.length ? (
        <ul className="divide-y divide-line">
          {p.labels.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
              <span className="inline-flex min-w-0 items-center gap-2 font-medium break-words">
                <Spot colour={LABEL_COLOURS[l.colour]} />
                {l.name}
              </span>
              {manage ? (
                <span className="flex gap-2">
                  <FormDialog
                    trigger="Edit"
                    label={`Edit label ${l.name}`}
                    title={`Edit ${l.name}`}
                    submit="Save changes"
                    onSubmit={(v) => save(`/${l.id}`, 'PATCH', v, 'Label saved')}
                  >
                    <LabelFields label={l} />
                  </FormDialog>
                  <ConfirmButton
                    variant="ghost"
                    trigger="Delete"
                    label={`Delete label ${l.name}`}
                    title={`Delete ${l.name}?`}
                    description="It is taken off every task that has it."
                    confirm="Delete label"
                    onConfirm={() => save(`/${l.id}`, 'DELETE', undefined, 'Label deleted')}
                  />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No labels yet.">Labels group tasks across milestones and statuses, such as “Payments”.</EmptyState>
      )}
    </Panel>
  );
}

function LabelFields({ label: l }: { label?: Schemas['LabelDto'] }) {
  return (
    <>
      <Field label="Name">
        <Input name="name" required maxLength={30} defaultValue={l?.name} />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Colour</legend>
        <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
          {Object.entries(LABEL_COLOURS).map(([key, colour]) => (
            <label key={key} className="flex items-center gap-2.5 py-1.5">
              <input type="radio" name="colour" value={key} defaultChecked={key === (l?.colour ?? 'TEAL')} className="size-4 accent-primary" />
              <Spot colour={colour} />
              {key.charAt(0) + key.slice(1).toLowerCase()}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
