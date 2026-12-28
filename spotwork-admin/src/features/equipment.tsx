'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName } from '@/shared/lib/format';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, given } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, Button, Facts, OrgName, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { EQUIPMENT_KINDS, EQUIPMENT_STATES, MyEquipment } from '@/shared/work/equipment';

type Item = Schemas['EquipmentDto'];
type State = Schemas['EquipmentState'];

const StateBadge = ({ state }: { state: State }) => <Badge tone={EQUIPMENT_STATES[state][1]}>{EQUIPMENT_STATES[state][0]}</Badge>;

export function EquipmentList() {
  const organisationId = useOrganisationFilter();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [state, setState] = useState<State | ''>('');
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['equipment', 'list', { search, state, organisationId, page }],
    queryFn: () => api<Schemas['EquipmentPageDto']>('/equipment', { query: { search: search || undefined, state: state || undefined, organisationId, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Equipment" description="What belongs to the company, and who has it." actions={<AddEquipment onAdded={(e) => router.push(`/equipment/${e.id}`)} />} />
      <div className="grid grid-cols-1 gap-5">
        <Panel
          title="All equipment"
          actions={
            <>
              <Input type="search" aria-label="Search equipment" placeholder="Number, name or person" className="h-9 w-56" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
              <Select aria-label="State" className="h-9 w-40" value={state} onChange={(e) => { setState(e.target.value as State | ''); setPage(1); }}>
                <option value="">Everything</option>
                {Object.entries(EQUIPMENT_STATES).map(([value, [name]]) => <option key={value} value={value}>{name}</option>)}
              </Select>
            </>
          }
        >
          <QueryView query={list} rows={5}>
            {(data) =>
              data.items.length ? (
                <>
                  <Table caption="Equipment" head={['Number', 'What', 'State', 'Who has it', 'Company']}>
                    {data.items.map((e) => (
                      <tr key={e.id}>
                        <td className="whitespace-nowrap">
                          <Link href={`/equipment/${e.id}`} className="font-medium text-primary underline">{e.tag}</Link>
                        </td>
                        <td>
                          {e.name}
                          <span className="block text-sm text-muted">{EQUIPMENT_KINDS[e.kind]}</span>
                        </td>
                        <td><StateBadge state={e.state} /></td>
                        <td>
                          {e.loan?.person ? fullName(e.loan.person) : ''}
                          {e.loan ? <span className="block text-sm text-muted">{e.loan.confirmedAt ? `since ${formatDate(e.loan.givenOn)}` : 'not confirmed yet'}</span> : null}
                        </td>
                        <td><OrgName org={e.organisation} /></td>
                      </tr>
                    ))}
                  </Table>
                  <Pager {...data} noun={['thing', 'things']} onPage={setPage} />
                </>
              ) : (
                <EmptyState title={search || state ? 'Nothing matches.' : 'There is no equipment yet.'}>{search || state ? undefined : 'Add laptops, phones and keys, then give them to people.'}</EmptyState>
              )
            }
          </QueryView>
        </Panel>
        <MyEquipment quiet />
      </div>
    </>
  );
}

function EquipmentFields({ item }: { item?: Item }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Number" hint="The one on its label.">
          <Input name="tag" required maxLength={40} defaultValue={item?.tag} />
        </Field>
        <Field label="Kind">
          <Select name="kind" defaultValue={item?.kind ?? 'LAPTOP'}>
            {Object.entries(EQUIPMENT_KINDS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Name" hint="Such as the brand and model.">
        <Input name="name" required minLength={2} maxLength={120} defaultValue={item?.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Serial number">
          <Input name="serial" maxLength={80} defaultValue={item?.serial} />
        </Field>
        <Field label="Bought on">
          <Input type="date" name="boughtOn" defaultValue={item?.boughtOn?.slice(0, 10)} />
        </Field>
      </div>
      <Field label="Note">
        <Textarea name="note" rows={2} maxLength={500} defaultValue={item?.note} />
      </Field>
    </>
  );
}

function AddEquipment({ onAdded }: { onAdded: (e: Item) => void }) {
  const queries = useQueryClient();
  const filter = useOrganisationFilter();
  const organisations = useOrganisations().data ?? [];
  return (
    <FormDialog
      trigger={<><Plus aria-hidden /> Add equipment</>}
      variant="primary"
      title="Add equipment"
      submit="Add"
      onSubmit={async (v) => {
        const made = await api<Item>('/equipment', { method: 'POST', body: given(v) });
        await queries.invalidateQueries({ queryKey: ['equipment'] });
        toast('Added');
        onAdded(made);
      }}
    >
      <Field label="Belongs to">
        <Select name="organisationId" required defaultValue={filter || organisations[0]?.id}>
          {organisations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </Select>
      </Field>
      <EquipmentFields />
    </FormDialog>
  );
}

export function EquipmentItem({ id }: { id: string }) {
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ['equipment', id], queryFn: () => api<Item>(`/equipment/${id}`) });
  const act = async (path: string, method: 'POST' | 'PATCH', body: object, done: string) => {
    await api(`/equipment/${id}${path}`, { method, body });
    await queries.invalidateQueries({ queryKey: ['equipment'] });
    toast(done);
  };
  return (
    <>
      <Link href="/equipment" className="mb-4 inline-block text-sm font-medium text-primary underline">All equipment</Link>
      <QueryView query={query}>
        {(e) => (
          <>
            <PageHeader
              title={e.name}
              description={<span className="flex flex-wrap items-center gap-3">Number {e.tag} <StateBadge state={e.state} /></span>}
              actions={
                <>
                  <FormDialog trigger="Edit" title={`Edit ${e.name}`} submit="Save" onSubmit={({ boughtOn, ...v }) => act('', 'PATCH', { ...v, boughtOn: boughtOn || null }, 'Saved')}>
                    <EquipmentFields item={e} />
                  </FormDialog>
                  {e.state === 'FREE' ? (
                    <>
                      <FormDialog trigger="Retire" title="No longer used?" description="It stays in the list with its history, and cannot be given to anyone." submit="Retire" onSubmit={({ reason }) => act('/retire', 'POST', { retired: true, reason }, 'No longer used')}>
                        <Field label="Why?" hint="Such as sold, broken or lost.">
                          <Input name="reason" required maxLength={300} />
                        </Field>
                      </FormDialog>
                      <FormDialog trigger="Give to someone" variant="primary" title={`Give ${e.name}`} description="They are told, and asked to confirm that they have it." submit="Give" onSubmit={(v) => act('/give', 'POST', given(v), 'Given')}>
                        <PersonPicker name="userId" label="To whom?" required />
                        <Field label="Note" hint="Its condition, and what goes with it. They can read this.">
                          <Input name="note" maxLength={300} />
                        </Field>
                      </FormDialog>
                    </>
                  ) : e.state === 'GIVEN' ? (
                    <FormDialog trigger="Take back" variant="primary" title={`Take back ${e.name}`} submit="Take back" onSubmit={(v) => act('/return', 'POST', given(v), 'Taken back')}>
                      <Field label="Note" hint="Its condition, or that it was lost.">
                        <Input name="note" maxLength={300} />
                      </Field>
                    </FormDialog>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => void act('/retire', 'POST', { retired: false }, 'In use again').catch((x: Error) => toast(x.message))}>Use again</Button>
                  )}
                </>
              }
            />
            <div className="grid grid-cols-1 gap-5">
              <Panel title="About it">
                <Facts
                  items={[
                    ['Kind', EQUIPMENT_KINDS[e.kind]],
                    ['Belongs to', e.organisation.name],
                    ['Serial number', e.serial || null],
                    ['Bought on', e.boughtOn && formatDate(e.boughtOn)],
                    ['Note', e.note || null],
                    ...(e.retiredAt ? ([['No longer used since', `${formatDate(e.retiredAt)}. ${e.retiredReason}`]] as [string, string][]) : []),
                  ]}
                />
              </Panel>
              <Panel title="Who had it">
                {e.history.length ? (
                  <Table caption="Who had it" head={['Person', 'From', 'To', 'Notes']}>
                    {e.history.map((l) => (
                      <tr key={l.id}>
                        <td className="font-medium">
                          {l.person ? fullName(l.person) : 'Someone'}
                          {l.returnedOn ? null : <span className="block text-sm font-normal text-muted">{l.confirmedAt ? `Confirmed ${formatDate(l.confirmedAt)}` : 'Not confirmed yet'}</span>}
                        </td>
                        <td className="whitespace-nowrap">{formatDate(l.givenOn)}</td>
                        <td className="whitespace-nowrap">{l.returnedOn ? formatDate(l.returnedOn) : 'Now'}</td>
                        <td>{[l.givenNote, l.returnNote && `Taken back: ${l.returnNote}`].filter(Boolean).join('. ')}</td>
                      </tr>
                    ))}
                  </Table>
                ) : (
                  <EmptyState title="Nobody has had it yet." />
                )}
              </Panel>
            </div>
          </>
        )}
      </QueryView>
    </>
  );
}
