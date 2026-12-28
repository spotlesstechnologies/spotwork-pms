'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, fullName, shiftDay } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, Button, Facts, PageHeader, Panel, type Tone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { CaseEntries, CaseWriter } from '@/shared/work/hr-cases';

type Case = Schemas['HrCaseDto'];
type State = Schemas['HrCaseState'];

const KINDS: Record<Schemas['HrCaseKind'], string> = {
  CONCERN: 'Concern or complaint',
  CONDUCT: 'Conduct',
  PERFORMANCE: 'Performance',
  HEALTH: 'Health',
  ADJUSTMENT: 'Support at work',
  PAY: 'Pay and contract',
  OTHER: 'Something else',
};
const STATES: Record<State, [name: string, tone: Tone]> = { OPEN: ['Open', 'primary'], CLOSED: ['Closed', 'neutral'], EXPIRED: ['May be deleted', 'warn'] };
const StateBadge = ({ state }: { state: State }) => <Badge tone={STATES[state][1]}>{STATES[state][0]}</Badge>;
const nameOf = (p: Schemas['PersonRefDto'] | null) => (p ? fullName(p) : 'Someone');

export function HrCases() {
  const organisationId = useOrganisationFilter();
  const [search, setSearch] = useState('');
  const [state, setState] = useState<State | ''>('OPEN');
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['hr-cases', 'list', { search, state, organisationId, page }],
    queryFn: () => api<Schemas['HrCasePageDto']>('/hr-cases', { query: { search: search || undefined, state: state || undefined, organisationId, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="HR cases" description="Confidential. Only HR reads them, and the person reads what is shared. The audit log keeps who opened one." actions={<OpenCase />} />
      <Panel
        title="Cases"
        actions={
          <>
            <Input type="search" aria-label="Search cases" placeholder="Number, title or person" className="h-9 w-56" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <Select aria-label="State" className="h-9 w-44" value={state} onChange={(e) => { setState(e.target.value as State | ''); setPage(1); }}>
              <option value="">All</option>
              {Object.entries(STATES).map(([value, [name]]) => <option key={value} value={value}>{name}</option>)}
            </Select>
          </>
        }
      >
        <QueryView query={list} rows={5}>
          {(data) =>
            data.items.length ? (
              <>
                <Table caption="HR cases" head={['Number', 'About', 'Case', 'State', 'Handled by', 'Last written']}>
                  {data.items.map((c) => (
                    <tr key={c.id}>
                      <td className="tabular-nums">#{c.number}</td>
                      <td className="font-medium whitespace-nowrap">{nameOf(c.about)}</td>
                      <td>
                        <Link href={`/hr-cases/${c.id}`} className="font-medium text-primary underline">{c.title}</Link>
                        <span className="block text-sm text-muted">{KINDS[c.kind]}{c.raisedByThem ? ', raised by them' : ''}</span>
                      </td>
                      <td><StateBadge state={c.state} /></td>
                      <td>
                        {c.handlers.map(fullName).join(', ') || <span className="text-muted">Nobody yet</span>}
                        {c.onlyNamed ? <span className="block text-sm text-muted">Only they can open it</span> : null}
                      </td>
                      <td className="whitespace-nowrap">{formatDate(c.lastEntryAt ?? c.createdAt)}</td>
                    </tr>
                  ))}
                </Table>
                <Pager {...data} noun={['case', 'cases']} onPage={setPage} />
              </>
            ) : (
              <EmptyState title={search || state ? 'Nothing matches.' : 'There are no cases.'} />
            )
          }
        </QueryView>
      </Panel>
    </>
  );
}

const KindField = ({ kind }: { kind?: Case['kind'] }) => (
  <Field label="Kind">
    <Select name="kind" defaultValue={kind ?? 'CONCERN'}>
      {Object.entries(KINDS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </Select>
  </Field>
);

function OpenCase() {
  const queries = useQueryClient();
  const router = useRouter();
  const me = useMe().id;
  return (
    <CaseWriter
      name="open"
      trigger={<><Plus aria-hidden /> Open a case</>}
      title="Open a case"
      description="The person is not told. They read only what you share with them later."
      submit="Open"
      onSend={async ({ userId, kind, title, text }, fileIds, data) => {
        const { id } = await api<Schemas['HrCaseCreatedDto']>('/hr-cases', { method: 'POST', body: { userId, kind, title, text, onlyNamed: data.has('onlyNamed'), fileIds } });
        await queries.invalidateQueries({ queryKey: ['hr-cases'] });
        toast('Case opened');
        router.push(`/hr-cases/${id}`);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <PersonPicker name="userId" label="About whom?" exclude={[me]} required />
        <KindField />
      </div>
      <Field label="In a few words" hint="Read by HR only.">
        <Input name="title" required minLength={3} maxLength={160} />
      </Field>
      <Checkbox name="onlyNamed" label="Only I can open it" hint="You can add others in HR later." />
    </CaseWriter>
  );
}

export function HrCase({ id }: { id: string }) {
  const queries = useQueryClient();
  const router = useRouter();
  const query = useQuery({ queryKey: ['hr-cases', id], queryFn: () => api<Case>(`/hr-cases/${id}`) });
  const act = async (path: string, method: 'POST' | 'PATCH', body: object | undefined, done: string) => {
    await api(`/hr-cases/${id}${path}`, { method, body });
    await queries.invalidateQueries({ queryKey: ['hr-cases'] });
    toast(done);
  };
  return (
    <>
      <Link href="/hr-cases" className="mb-4 inline-block text-sm font-medium text-primary underline">All cases</Link>
      <QueryView query={query}>
        {(c) => (
          <>
            <PageHeader
              title={c.title}
              description={<span className="flex flex-wrap items-center gap-3">#{c.number}, about {nameOf(c.about)} <StateBadge state={c.state} /></span>}
              actions={
                <>
                  <EditCase item={c} onSave={(body) => act('', 'PATCH', body, 'Saved')} />
                  {c.state === 'OPEN' ? (
                    <>
                      <FormDialog trigger="Close" title={`Close case #${c.number}`} description="The person is not told of the outcome. Share an entry with them first if they should know." submit="Close the case" onSubmit={(v) => act('/close', 'POST', v, 'Case closed')}>
                        <Field label="Outcome" hint="Read by HR only.">
                          <Textarea name="outcome" required rows={4} maxLength={4000} />
                        </Field>
                        <Field label="Keep until" hint="It can be deleted after this day. How long to keep it depends on the law: ask whoever advises you.">
                          <Input type="date" name="keepUntil" required min={companyToday()} defaultValue={shiftDay(companyToday(), 6 * 365)} />
                        </Field>
                      </FormDialog>
                      <CaseWriter
                        name={id}
                        trigger="Write"
                        title="Write in the case"
                        submit="Save"
                        label="Text"
                        onSend={({ text }, fileIds, data) => act('/entries', 'POST', { text, shared: data.get('shared') === 'yes', fileIds }, 'Saved')}
                      >
                        <Field label="Who reads it?" hint="What was shared cannot be taken back.">
                          <Select name="shared" defaultValue="no">
                            <option value="no">HR only</option>
                            <option value="yes">Share it with {nameOf(c.about)}</option>
                          </Select>
                        </Field>
                      </CaseWriter>
                    </>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => void act('/reopen', 'POST', undefined, 'Open again').catch((x: Error) => toast(x.message))}>Open again</Button>
                  )}
                  {c.state === 'EXPIRED' ? (
                    <ConfirmButton
                      trigger="Delete"
                      title={`Delete case #${c.number}?`}
                      description="Everything written in it and its files are deleted for good."
                      confirm="Delete for good"
                      onConfirm={async () => {
                        await api(`/hr-cases/${id}`, { method: 'DELETE' });
                        router.push('/hr-cases');
                        await queries.invalidateQueries({ queryKey: ['hr-cases', 'list'] });
                        toast('Deleted');
                      }}
                    />
                  ) : null}
                </>
              }
            />
            <div className="grid grid-cols-1 gap-5">
              <Panel title="About it">
                <Facts
                  items={[
                    ['Kind', KINDS[c.kind]],
                    ['Opened', `${formatDate(c.createdAt)}, by ${c.raisedByThem ? 'the person' : 'HR'}`],
                    ['Handled by', c.handlers.map(fullName).join(', ') || 'Nobody yet'],
                    ['Who can open it', c.onlyNamed ? 'Only those who handle it' : 'Everyone in HR who looks after this person'],
                    ...(c.closedAt ? ([['Closed', formatDate(c.closedAt)], ['Outcome', c.outcome], ['Kept until', c.keepUntil && formatDate(c.keepUntil)]] as [string, string][]) : []),
                  ]}
                />
              </Panel>
              <Panel title="What was written">
                <CaseEntries entries={c.entries} aboutId={c.about?.id} inHr />
              </Panel>
            </div>
          </>
        )}
      </QueryView>
    </>
  );
}

function EditCase({ item: c, onSave }: { item: Case; onSave: (body: object) => Promise<void> }) {
  const people = [...new Map([...c.handlers, ...c.possibleHandlers].map((p) => [p.id, p])).values()];
  return (
    <FormDialog
      trigger="Change"
      title={`Change case #${c.number}`}
      submit="Save"
      onSubmit={({ kind, title }, data) => onSave({ kind, title, onlyNamed: data.has('onlyNamed'), handlerIds: data.getAll('handlerIds') })}
    >
      <Field label="In a few words">
        <Input name="title" required minLength={3} maxLength={160} defaultValue={c.title} />
      </Field>
      <KindField kind={c.kind} />
      <fieldset>
        <legend className="mb-1 font-medium">Handled by</legend>
        {people.map((p) => <Checkbox key={p.id} name="handlerIds" value={p.id} defaultChecked={c.handlers.some((h) => h.id === p.id)} label={fullName(p)} />)}
      </fieldset>
      <Checkbox name="onlyNamed" defaultChecked={c.onlyNamed} label="Only those who handle it can open it" hint="If you leave yourself out, you can no longer open it either." />
    </FormDialog>
  );
}
