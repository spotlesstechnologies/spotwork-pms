'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName } from '@/shared/lib/format';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, Button, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

type RequestType = Schemas['RequestTypeDto'];
type Rule = Schemas['ApproverRule'];

const RULES: Record<Rule, string> = { LINE_MANAGER: 'Their line manager', DEPARTMENT_HEAD: 'Their department head', PERSON: 'One person' };
const MOST_STAGES = 6;

const bodyOf = (v: FormValues, data: FormData) => ({
  name: v.name,
  description: v.description,
  needsAmount: data.has('needsAmount'),
  confidential: data.has('confidential'),
  stages: data.getAll('stage').map((key) => {
    const at = (field: string) => v[`${field}:${key as string}`];
    return { name: at('name'), approver: at('approver'), personId: at('person') || null };
  }),
});

export function RequestTypes() {
  const queries = useQueryClient();
  const chosen = useOrganisationFilter();
  const organisations = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const [showArchived, setShowArchived] = useState(false);
  const types = useQuery({ queryKey: ['request-types'], queryFn: () => api<Schemas['RequestTypeListDto']>('/request-types') });
  const save = async (path: string, method: 'POST' | 'PATCH', body: object, done: string) => {
    await api(`/request-types${path}`, { method, body });
    await queries.invalidateQueries({ queryKey: ['request-types'] });
    toast(done);
  };
  return (
    <>
      <PageHeader
        title="Approval Workflows"
        description="What staff can ask for, and who decides, one after another. Nobody decides on their own request: it goes to whoever is above them."
        actions={
          <FormDialog trigger={<><Plus aria-hidden /> Add a kind</>} variant="primary" title="Add a kind of request" submit="Add" onSubmit={(v, data) => save('', 'POST', { ...bodyOf(v, data), organisationId: v.organisationId }, `${v.name} added`)}>
            <Field label="For staff of" hint="And of the companies beneath it.">
              <Select name="organisationId" defaultValue={chosen || organisations.find((o) => !o.parentId)?.id}>
                {organisations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </Field>
            <TypeFields />
          </FormDialog>
        }
      />
      <div className="mb-4">
        <Checkbox label="Show archived" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
      </div>
      <QueryView query={types}>
        {({ items }) => {
          const shown = items.filter((t) => (showArchived || !t.archived) && (!chosen || t.organisationId === chosen));
          return shown.length ? (
            <div className="grid gap-5 lg:grid-cols-2">
              {shown.map((t) => (
                <Panel
                  key={t.id}
                  title={t.name}
                  note={t.organisationName}
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      <FormDialog trigger="Edit" label={`Edit ${t.name}`} title={`Edit ${t.name}`} description="Requests already sent keep the approvers they were given." submit="Save changes" onSubmit={(v, data) => save(`/${t.id}`, 'PATCH', bodyOf(v, data), 'Changes saved')}>
                        <TypeFields type={t} />
                      </FormDialog>
                      <ConfirmButton
                        trigger={t.archived ? 'Restore' : 'Archive'}
                        label={`${t.archived ? 'Restore' : 'Archive'} ${t.name}`}
                        title={`${t.archived ? 'Restore' : 'Archive'} ${t.name}?`}
                        description={t.archived ? 'Staff can send it again.' : 'Nobody can send new ones. Those already sent go on.'}
                        confirm={t.archived ? 'Restore' : 'Archive'}
                        onConfirm={() => save(`/${t.id}`, 'PATCH', { archived: !t.archived }, `${t.name} ${t.archived ? 'restored' : 'archived'}`)}
                      />
                    </div>
                  }
                >
                  <div className="grid gap-3 p-5">
                    {t.archived || t.confidential || t.needsAmount ? (
                      <p className="flex flex-wrap gap-2">
                        {t.archived ? <Badge>Archived</Badge> : null}
                        {t.confidential ? <Badge tone="warn">Confidential</Badge> : null}
                        {t.needsAmount ? <Badge>Needs an amount</Badge> : null}
                      </p>
                    ) : null}
                    {t.description ? <p>{t.description}</p> : null}
                    <ol aria-label={`Stages of ${t.name}`} className="grid list-decimal gap-1 pl-5">
                      {t.stages.map((s, i) => (
                        <li key={i}>
                          {s.name}: <span className="text-muted">{s.person ? fullName(s.person) : RULES[s.approver]}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </Panel>
              ))}
            </div>
          ) : (
            <Panel>
              <EmptyState title="No kinds of request here yet.">Staff can send requests once there is one.</EmptyState>
            </Panel>
          );
        }}
      </QueryView>
    </>
  );
}

function TypeFields({ type: t }: { type?: RequestType }) {
  const [stages, setStages] = useState(() =>
    (t?.stages ?? [{ name: 'Line manager', approver: 'LINE_MANAGER' as const, person: null }]).map((s, i) => ({ ...s, key: String(i) })),
  );
  const [next, setNext] = useState(stages.length);
  return (
    <>
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={80} defaultValue={t?.name} />
      </Field>
      <Field label="When should people use it?">
        <Textarea name="description" maxLength={500} defaultValue={t?.description} />
      </Field>
      <div>
        <Checkbox name="needsAmount" label="An amount of money must be given" defaultChecked={t?.needsAmount} />
        <Checkbox name="confidential" label="Confidential" hint="Only whoever sends it and those who decide can read it." defaultChecked={t?.confidential} />
      </div>
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Who decides, in order</legend>
        {stages.map((s, i) => (
          <div key={s.key} role="group" aria-label={`Stage ${i + 1}`} className="grid gap-3 rounded-md border border-line p-3">
            <input type="hidden" name="stage" value={s.key} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Stage">
                <Input name={`name:${s.key}`} required minLength={2} maxLength={60} defaultValue={s.name} />
              </Field>
              <Field label="Decided by">
                <Select name={`approver:${s.key}`} value={s.approver} onChange={(e) => setStages(stages.map((x) => (x.key === s.key ? { ...x, approver: e.target.value as Rule } : x)))}>
                  {Object.entries(RULES).map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {s.approver === 'PERSON' ? <PersonPicker name={`person:${s.key}`} label="Who?" required defaultValue={s.person} /> : null}
            {stages.length > 1 ? (
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" disabled={i === 0} aria-label={`Move stage ${i + 1} up`} onClick={() => setStages([...stages.slice(0, i - 1), s, stages[i - 1]!, ...stages.slice(i + 1)])}>
                  <ArrowUp aria-hidden /> Earlier
                </Button>
                <Button size="sm" variant="ghost" aria-label={`Remove stage ${i + 1}`} onClick={() => setStages(stages.filter((x) => x.key !== s.key))}>
                  <Trash2 aria-hidden /> Remove
                </Button>
              </div>
            ) : null}
          </div>
        ))}
        {stages.length < MOST_STAGES ? (
          <Button
            size="sm"
            variant="secondary"
            className="justify-self-start"
            onClick={() => {
              setStages([...stages, { key: String(next), name: '', approver: 'PERSON', person: null }]);
              setNext(next + 1);
            }}
          >
            <Plus aria-hidden /> Add a stage
          </Button>
        ) : null}
      </fieldset>
    </>
  );
}
