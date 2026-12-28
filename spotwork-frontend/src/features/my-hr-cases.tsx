'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName } from '@/shared/lib/format';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { Field, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { CaseEntries, CaseWriter } from '@/shared/work/hr-cases';

const nameOf = (c: { number: number; title: string }) => c.title || `A matter HR opened with you, #${c.number}`;
const State = ({ open }: { open: boolean }) => <Badge tone={open ? 'primary' : 'neutral'}>{open ? 'Open' : 'Closed'}</Badge>;

export function MyHrCases() {
  const queries = useQueryClient();
  const router = useRouter();
  const mine = useQuery({ queryKey: ['hr-cases', 'mine'], queryFn: () => api<Schemas['MyHrCasesDto']>('/hr-cases/mine') });
  const readers = useQuery({ queryKey: ['hr-cases', 'readers'], queryFn: () => api<Schemas['HrReadersDto']>('/hr-cases/mine/readers') });
  return (
    <>
      <PageHeader
        title="Talk to HR"
        description="A concern, a complaint, your health, your contract. Your manager and the administrators of SpotWork cannot read it."
        actions={
          readers.data?.total ? (
            <CaseWriter
              name="new"
              trigger={<><Plus aria-hidden /> Write to HR</>}
              title="Write to HR"
              submit="Send"
              label="What is it about?"
              onSend={async ({ title, text, readerId }, fileIds) => {
                const { id } = await api<Schemas['HrCaseCreatedDto']>('/hr-cases/mine', { method: 'POST', body: { title, text, readerId: readerId || undefined, fileIds } });
                await queries.invalidateQueries({ queryKey: ['hr-cases'] });
                toast('Sent to HR');
                router.push(`/hr-cases/${id}`);
              }}
            >
              <Field label="In a few words">
                <Input name="title" required minLength={3} maxLength={160} />
              </Field>
              <ReaderField readers={readers.data.items} />
            </CaseWriter>
          ) : null
        }
      />
      <div className="grid grid-cols-1 gap-5">
        {readers.data?.total === 0 ? <Notice tone="warn">Nobody in HR is set up to read this yet. Speak to your manager, or to an administrator.</Notice> : null}
        <Panel title="Between you and HR">
          <QueryView query={mine} rows={3}>
            {({ items }) =>
              items.length ? (
                <Table caption="Between you and HR" head={['About', 'State', 'Last written']}>
                  {items.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/hr-cases/${c.id}`} className="font-medium text-primary underline">{nameOf(c)}</Link>
                      </td>
                      <td><State open={c.open} /></td>
                      <td className="whitespace-nowrap">{formatDate(c.lastEntryAt ?? c.createdAt)}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <EmptyState title="There is nothing here.">What you write to HR, and what HR writes to you, appears here.</EmptyState>
              )
            }
          </QueryView>
        </Panel>
      </div>
    </>
  );
}

export function MyHrCase({ id }: { id: string }) {
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ['hr-cases', 'mine', id], queryFn: () => api<Schemas['MyHrCaseDto']>(`/hr-cases/mine/${id}`) });
  return (
    <>
      <Link href="/hr-cases" className="mb-4 inline-block text-sm font-medium text-primary underline">Talk to HR</Link>
      <QueryView query={query}>
        {(c) => (
          <>
            <PageHeader
              title={nameOf(c)}
              description={<State open={c.open} />}
              actions={
                c.open && !c.needsReader ? (
                  <CaseWriter
                    name={id}
                    trigger="Write"
                    title="Write to HR"
                    submit="Send"
                    label="Your words"
                    onSend={async ({ text }, fileIds) => {
                      await api(`/hr-cases/mine/${id}/entries`, { method: 'POST', body: { text, fileIds } });
                      await queries.invalidateQueries({ queryKey: ['hr-cases'] });
                      toast('Sent');
                    }}
                  />
                ) : null
              }
            />
            {c.needsReader ? <ChooseReader id={id} /> : null}
            <Panel title="What was written" note="HR may keep notes of its own beside this.">
              <CaseEntries entries={c.entries} />
            </Panel>
          </>
        )}
      </QueryView>
    </>
  );
}

/** The one person who was to read it left HR, or moved. Nobody else was let in. */
function ChooseReader({ id }: { id: string }) {
  const queries = useQueryClient();
  const readers = useQuery({ queryKey: ['hr-cases', 'readers'], queryFn: () => api<Schemas['HrReadersDto']>('/hr-cases/mine/readers') });
  return (
    <div className="mb-5 grid justify-items-start gap-3">
      <Notice tone="warn">The person you chose can no longer read this. Nobody else was given it.</Notice>
      {readers.data?.total ? (
        <FormDialog
          trigger="Choose who reads it"
          variant="primary"
          title="Who should read it?"
          submit="Save"
          onSubmit={async ({ readerId }) => {
            await api(`/hr-cases/mine/${id}/reader`, { method: 'POST', body: { readerId: readerId || undefined } });
            await queries.invalidateQueries({ queryKey: ['hr-cases'] });
            toast('Saved');
          }}
        >
          <ReaderField readers={readers.data.items} />
        </FormDialog>
      ) : null}
    </div>
  );
}

const ReaderField = ({ readers }: { readers: Schemas['PersonRefDto'][] }) => (
  <Field label="Who should read it?" hint="Choose one person if it is about somebody else in HR. If that person leaves HR, you choose again. Only if your account is closed by then can others in HR who look after you read it.">
    <Select name="readerId">
      <option value="">Everyone in HR who looks after me</option>
      {readers.map((p) => <option key={p.id} value={p.id}>Only {fullName(p)}</option>)}
    </Select>
  </Field>
);
