'use client';

import { Plus } from 'lucide-react';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName, label } from '@/shared/lib/format';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { toast } from '@/shared/ui/toast';
import { RATINGS, RiskList } from '@/shared/work/risk-list';
import { useRefreshWork } from './task-form';

type Project = Schemas['ProjectDto'];
type Risk = Schemas['RiskDto'];

const body = (v: FormValues) => ({ ...v, ownerId: v.ownerId || null, reviewDate: v.reviewDate || null });

export function Risks({ project: p }: { project: Project }) {
  const refresh = useRefreshWork();
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', data: object | undefined, done: string) => {
    await api(`/projects/${p.id}/risks${path}`, { method, body: data });
    await refresh();
    toast(done);
  };
  return (
    <RiskList
      scope={{ projectId: p.id }}
      hideProject
      empty="No open risks. Note anything that could stop this project from finishing well."
      add={
        p.canContribute ? (
          <FormDialog
            trigger={<><Plus aria-hidden /> Add risk</>}
            title="Add a risk"
            description="Something that may happen, and would harm the project if it did."
            submit="Add risk"
            onSubmit={(v) => save('', 'POST', body(v), 'Risk added')}
          >
            <RiskFields project={p} />
          </FormDialog>
        ) : null
      }
      actions={(r) =>
        p.canContribute ? (
          <div className="flex flex-wrap gap-2">
            <FormDialog
              trigger="Edit"
              label={`Edit ${r.title}`}
              title="Edit risk"
              submit="Save changes"
              onSubmit={(v) => save(`/${r.id}`, 'PATCH', body(v), 'Risk saved')}
            >
              <RiskFields project={p} risk={r} />
            </FormDialog>
            {p.canManage ? (
              <ConfirmButton
                variant="ghost"
                trigger="Delete"
                label={`Delete ${r.title}`}
                title="Delete this risk?"
                description="Close it instead if you may want to look back at it."
                confirm="Delete risk"
                onConfirm={() => save(`/${r.id}`, 'DELETE', undefined, 'Risk deleted')}
              />
            ) : null}
          </div>
        ) : null
      }
    />
  );
}

function RiskFields({ project, risk: r }: { project: Project; risk?: Risk }) {
  return (
    <>
      <Field label="What might happen?">
        <Input name="title" required minLength={2} maxLength={200} defaultValue={r?.title} />
      </Field>
      <Field label="What would it do?">
        <Textarea name="effect" maxLength={2000} defaultValue={r?.effect} />
      </Field>
      <Field label="What are we doing about it?">
        <Textarea name="response" maxLength={2000} defaultValue={r?.response} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {([['likelihood', 'Likelihood'], ['impact', 'Impact']] as const).map(([name, text]) => (
          <Field key={name} label={text}>
            <Select name={name} defaultValue={r?.[name] ?? 'MEDIUM'}>
              {RATINGS.map((v) => (
                <option key={v} value={v}>
                  {label(v)}
                </option>
              ))}
            </Select>
          </Field>
        ))}
        <Field label="Watched by">
          <Select name="ownerId" defaultValue={r?.owner?.id ?? ''}>
            <option value="">Nobody yet</option>
            {project.members
              .filter((m) => m.role !== 'VIEWER' || m.id === r?.owner?.id)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {fullName(m)}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Look at it again on">
          <Input type="date" name="reviewDate" defaultValue={r?.reviewDate?.slice(0, 10)} />
        </Field>
        {r ? (
          <Field label="Where it stands">
            <Select name="state" defaultValue={r.state}>
              <option value="OPEN">Open: it could still happen</option>
              <option value="HAPPENED">It happened</option>
              <option value="CLOSED">Closed: it can no longer happen</option>
            </Select>
          </Field>
        ) : null}
      </div>
    </>
  );
}
