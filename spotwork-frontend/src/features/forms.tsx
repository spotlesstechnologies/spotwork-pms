'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, plural } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { Field, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, PageHeader, Panel, type Tone } from '@/shared/ui/primitives';
import { ViewSwitch } from '@/shared/work/timeline';
import { NavCount } from '@/shared/shell/nav-count';
import type { FormsView } from './form-logic';

export const KINDS: Record<Schemas['FormKind'], string> = { FORM: 'Form', SURVEY: 'Survey', POLL: 'Poll', REQUEST: 'Request', INCIDENT: 'Incident report' };
const STATES: Record<Schemas['FormState'], [name: string, tone: Tone]> = { DRAFT: ['Draft', 'neutral'], OPEN: ['Open', 'good'], CLOSED: ['Closed', 'neutral'] };
export const FormStateBadge = ({ state }: { state: Schemas['FormState'] }) => <Badge tone={STATES[state][1]}>{STATES[state][0]}</Badge>;

const VIEWS: Record<FormsView, { name: string; href: string; about: string; empty: string }> = {
  to_answer: { name: 'To answer', href: '/forms', about: 'Forms, surveys and polls that are open for you.', empty: 'There is nothing to answer now.' },
  managed: { name: 'Made here', href: '/forms?view=managed', about: 'Those you made, run, or read the answers of.', empty: 'You have not made any forms yet.' },
  all: { name: 'All', href: '/forms?view=all', about: 'Every form you can open.', empty: 'No forms yet.' },
};

export const useRefreshForms = () => {
  const queries = useQueryClient();
  return () => Promise.all([queries.invalidateQueries({ queryKey: ['forms'] }), queries.invalidateQueries({ queryKey: ['requests'] })]);
};

/** Surveys and polls that wait for an answer. Forms that can be sent at any time are not counted as work to do. */
export function FormsBadge({ collapsed }: { collapsed: boolean }) {
  const waiting = useForms('to_answer', '', 1).data?.items.filter((f) => f.kind === 'SURVEY' || f.kind === 'POLL').length ?? 0;
  return <NavCount n={waiting} of="to answer" collapsed={collapsed} />;
}

const useForms = (view: FormsView, search: string, page: number) =>
  useQuery({
    queryKey: ['forms', 'list', { view, search, page }],
    queryFn: () => api<Schemas['FormPageDto']>('/forms', { query: { view, search, page } }),
    placeholderData: keepPreviousData,
  });

export function Forms({ view }: { view: FormsView }) {
  const can = useCan()('form.manage');
  const [search, setSearch] = useState('');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const term = useDeferredValue(search.trim());
  const key = `${view}|${term}`;
  const forms = useForms(view, term, paging.key === key ? paging.page : 1);
  return (
    <>
      <PageHeader title="Forms and surveys" description={VIEWS[view].about} actions={<><ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} />{can ? <NewForm /> : null}</>} />
      <Panel>
        <div className="border-b border-line p-4">
          <Field label="Find" className="sm:max-w-sm">
            <Input type="search" placeholder="Title" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
        </div>
        <QueryView query={forms}>
          {(data) =>
            data.items.length ? (
              <>
                <Table caption={VIEWS[view].name} head={['Form', 'Kind', 'For', 'State', ...(view === 'to_answer' ? [] : ['Answers'])]}>
                  {data.items.map((f) => (
                    <tr key={f.id}>
                      <td className="min-w-56">
                        <Link href={`/forms/${f.id}${view === 'managed' && f.canSeeAnswers && f.responses ? '?view=results' : ''}`} className="font-medium text-primary underline-offset-2 hover:underline">
                          {f.title}
                        </Link>
                        <p className="text-sm text-muted">
                          {[f.anonymous ? 'Anonymous' : '', f.closesOn ? `until ${formatDate(f.closesOn)}` : '', f.answered ? 'you have answered' : ''].filter(Boolean).join(', ')}
                        </p>
                      </td>
                      <td className="whitespace-nowrap">{KINDS[f.kind]}</td>
                      <td className="min-w-40">{f.departmentName ? `${f.departmentName}, ${f.organisationName}` : f.organisationName}</td>
                      <td>
                        <FormStateBadge state={f.state} />
                      </td>
                      {view === 'to_answer' ? null : <td className="tabular-nums">{f.responses ?? ''}</td>}
                    </tr>
                  ))}
                </Table>
                <Pager {...data} noun={['form', 'forms']} onPage={(page) => setPaging({ key, page })} />
              </>
            ) : (
              <EmptyState title={term ? 'No forms match.' : VIEWS[view].empty} />
            )
          }
        </QueryView>
      </Panel>
    </>
  );
}

function NewForm() {
  const refresh = useRefreshForms();
  const router = useRouter();
  const chosen = useOrganisationFilter();
  const organisations = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const templates = useQuery({ queryKey: ['forms', 'templates'], queryFn: () => api<Schemas['FormTemplateListDto']>('/forms/templates') });
  const [key, setKey] = useState('');
  const [kind, setKind] = useState<Schemas['FormKind']>('SURVEY');
  const from = templates.data?.items.find((t) => t.key === key);
  return (
    <FormDialog
      trigger={<><Plus aria-hidden /> New form</>}
      variant="primary"
      title="New form"
      description="Nobody sees it until you open it."
      submit="Create"
      onSubmit={async (v) => {
        const form = await api<Schemas['FormDto']>('/forms', { method: 'POST', body: { title: v.title, kind, organisationId: v.organisationId, template: key || undefined } });
        await refresh();
        router.push(`/forms/${form.id}?view=edit`);
      }}
    >
      <Field label="Start from" hint={from ? `${plural(from.questionCount, 'question')}, which you can change` : undefined}>
        <Select
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            const next = templates.data?.items.find((t) => t.key === e.target.value);
            if (next) setKind(next.kind);
          }}
        >
          <option value="">An empty form</option>
          {templates.data?.items.map((t) => (
            <option key={t.key} value={t.key}>
              {t.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Title">
        <Input key={key} name="title" required minLength={3} maxLength={160} defaultValue={from?.title} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kind">
          <Select value={kind} onChange={(e) => setKind(e.target.value as Schemas['FormKind'])}>
            {Object.entries(KINDS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="For the staff of" hint="And of the companies beneath it.">
          <Select name="organisationId" defaultValue={chosen || organisations.find((o) => !o.parentId)?.id}>
            {organisations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </FormDialog>
  );
}
