'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName } from '@/shared/lib/format';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { Field, FormError, Input, Select } from '@/shared/ui/form';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, Button, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { KINDS, MySteps, useRefreshChecklists } from '@/shared/work/staff-checklists';
import { ViewSwitch } from '@/shared/work/timeline';
import { StartChecklist } from './staff-checklist';
import type { ChecklistView } from './staff-checklist-views';

type Kind = Schemas['StaffChecklistKind'];
type TemplateStep = Schemas['TemplateStepDto'];
type Draft = TemplateStep & { key: number };

const VIEWS: Record<ChecklistView, { name: string; href: string; about: string }> = {
  open: { name: 'Going on', href: '/checklists', about: 'What has to happen for people who join or leave, who does it and by when.' },
  finished: { name: 'Finished', href: '/checklists?view=finished', about: 'Checklists that were finished.' },
  steps: { name: 'Standard steps', href: '/checklists?view=steps', about: 'What a new checklist starts with. Those already started stay as they are.' },
};

export function StaffChecklists({ view }: { view: ChecklistView }) {
  const router = useRouter();
  return (
    <>
      <PageHeader
        title="Joining & Leaving"
        description={VIEWS[view].about}
        actions={
          <>
            <ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} />
            <StartChecklist onStarted={(c) => router.push(`/checklists/${c.id}`)} />
          </>
        }
      />
      {view === 'steps' ? (
        <StandardSteps />
      ) : (
        <div className="grid grid-cols-1 gap-5">
          <List closed={view === 'finished'} key={view} />
          {view === 'open' ? <MySteps quiet /> : null}
        </div>
      )}
    </>
  );
}

function List({ closed }: { closed: boolean }) {
  const organisationId = useOrganisationFilter();
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['staff-checklists', 'list', { closed, organisationId, page }],
    queryFn: () => api<Schemas['StaffChecklistPageDto']>('/staff-checklists', { query: { closed, organisationId, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel title={closed ? 'Finished' : 'Going on'}>
      <QueryView query={list} rows={4}>
        {(data) =>
          data.items.length ? (
            <>
              <Table caption="Checklists" head={['Person', 'What for', 'Day', 'Done', 'Looked after by']}>
                {data.items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/checklists/${c.id}`} className="font-medium text-primary underline">
                        {c.person ? fullName(c.person) : 'Someone'}
                      </Link>
                    </td>
                    <td>{KINDS[c.kind].name}</td>
                    <td className="whitespace-nowrap">{formatDate(c.day)}</td>
                    <td className="whitespace-nowrap tabular-nums">
                      {c.done} of {c.total} {c.overdue ? <Badge tone="bad">{c.overdue} late</Badge> : null}
                    </td>
                    <td>{c.owner ? fullName(c.owner) : ''}</td>
                  </tr>
                ))}
              </Table>
              <Pager {...data} noun={['checklist', 'checklists']} onPage={setPage} />
            </>
          ) : (
            <EmptyState title={closed ? 'None were finished yet.' : 'Nobody is joining or leaving.'}>
              {closed ? undefined : 'Start a checklist when someone is about to start here, or has agreed on a last day.'}
            </EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}

function StandardSteps() {
  const filter = useOrganisationFilter();
  const organisations = useOrganisations().data ?? [];
  const [kind, setKind] = useState<Kind>('JOINING');
  // The whole group, unless one company is chosen above.
  const organisationId = filter || (organisations.find((o) => !o.parentId) ?? organisations[0])?.id;
  const template = useQuery({
    queryKey: ['staff-checklists', 'template', { organisationId, kind }],
    queryFn: () => api<Schemas['StaffTemplateDto']>('/staff-checklists/template', { query: { organisationId, kind } }),
    enabled: Boolean(organisationId),
  });
  const name = organisations.find((o) => o.id === organisationId)?.name ?? 'this company';
  return (
    <Panel
      title={`Steps for ${name}`}
      actions={
        <Select aria-label="Which steps" className="h-9 w-60" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          <option value="JOINING">When someone joins</option>
          <option value="LEAVING">When someone leaves</option>
        </Select>
      }
    >
      <QueryView query={template} rows={5}>
        {(t) => <Editor key={`${organisationId}${kind}${template.dataUpdatedAt}`} template={t} organisationId={organisationId!} name={name} kind={kind} />}
      </QueryView>
    </Panel>
  );
}

function Editor({ template: t, organisationId, name, kind }: { template: Schemas['StaffTemplateDto']; organisationId: string; name: string; kind: Kind }) {
  const refresh = useRefreshChecklists();
  const [steps, setSteps] = useState<Draft[]>(() => t.steps.map((s, key) => ({ ...s, key })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const change = (key: number, more: Partial<Draft>) => setSteps((all) => all.map((s) => (s.key === key ? { ...s, ...more } : s)));
  const move = (from: number, to: number) => setSteps((all) => { const next = [...all]; next.splice(to, 0, ...next.splice(from, 1)); return next; });
  const save = async (list: Draft[], done: string, form?: FormData) => {
    setBusy(true);
    setError(null);
    try {
      const body = { organisationId, kind, steps: list.map(({ key, title, detail, who, days }) => ({ title, detail, who, days, ...(who === 'SOMEONE' ? { someoneId: form?.get(`someone-${key}`) || null } : {}) })) };
      await api('/staff-checklists/template', { method: 'POST', body });
      toast(done);
      await refresh();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const origin = t.from === name ? 'Written for this company.' : t.from ? `From ${t.from}. Saving makes a set of its own.` : 'The steps SpotWork comes with. Saving makes a set of your own.';
  return (
    <form className="grid gap-4 p-5" onSubmit={(e) => { e.preventDefault(); void save(steps, 'Steps saved', new FormData(e.currentTarget)); }}>
      <p className="text-sm text-muted">{origin} Days count from the first or last day: -3 is three days before it.</p>
      <FormError error={error} />
      <ol aria-label="Standard steps" className="grid gap-3">
        {steps.map((s, i) => (
          <li key={s.key}>
            <fieldset disabled={!t.canChange} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-2 lg:grid-cols-[2fr_2fr_11rem_6rem_auto] lg:items-end">
              <legend className="sr-only">Step {i + 1}</legend>
              <Field label="What">
                <Input required minLength={2} maxLength={120} value={s.title} onChange={(e) => change(s.key, { title: e.target.value })} />
              </Field>
              <Field label="Details">
                <Input maxLength={500} value={s.detail} onChange={(e) => change(s.key, { detail: e.target.value })} />
              </Field>
              <Field label="Who">
                <Select value={s.who} onChange={(e) => change(s.key, { who: e.target.value as TemplateStep['who'] })}>
                  <option value="HR">HR</option>
                  <option value="MANAGER">Line manager</option>
                  <option value="PERSON">The person</option>
                  <option value="SOMEONE">A colleague</option>
                </Select>
              </Field>
              <Field label="Days">
                <Input type="number" required min={-180} max={365} value={Number.isNaN(s.days) ? '' : s.days} onChange={(e) => change(s.key, { days: e.target.valueAsNumber })} />
              </Field>
              <span className="flex gap-1">
                <Button size="sm" variant="ghost" aria-label={`Move step ${i + 1} up`} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp aria-hidden /></Button>
                <Button size="sm" variant="ghost" aria-label={`Move step ${i + 1} down`} disabled={i === steps.length - 1} onClick={() => move(i, i + 1)}><ArrowDown aria-hidden /></Button>
                <Button size="sm" variant="ghost" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps((all) => all.filter((x) => x.key !== s.key))}><Trash2 aria-hidden /></Button>
              </span>
              {s.who === 'SOMEONE' ? <PersonPicker name={`someone-${s.key}`} label="Which colleague" required defaultValue={s.someoneId ? { id: s.someoneId, firstName: 'The colleague', lastName: 'chosen before' } : null} /> : null}
            </fieldset>
          </li>
        ))}
      </ol>
      {t.canChange ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={steps.length >= 50} onClick={() => setSteps((all) => [...all, { key: Math.max(-1, ...all.map((s) => s.key)) + 1, title: '', detail: '', who: 'HR', days: 0 }])}>
            <Plus aria-hidden /> Add a step
          </Button>
          <Button type="submit" busy={busy} disabled={!steps.length}>Save steps</Button>
          {t.from === name ? <Button variant="ghost" disabled={busy} onClick={() => void save([], 'Back to the steps from before')}>Use the usual steps again</Button> : null}
        </div>
      ) : (
        <p className="text-sm text-muted">Only those who manage the people of the whole company can change them.</p>
      )}
    </form>
  );
}
