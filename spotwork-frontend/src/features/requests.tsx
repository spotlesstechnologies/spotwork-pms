'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, formatMoney, fullName, label, sinceThen } from '@/shared/lib/format';
import { addFiles, clearUploads, useUploadsOf } from '@/shared/lib/uploads';
import { EmptyState, Loading, Pager, QueryView, Table } from '@/shared/ui/data';
import { Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { DropArea, FileButton, Uploads } from '@/shared/ui/files';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { Badge, Button, Notice, PageHeader, Panel, type Tone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ViewSwitch } from '@/shared/work/timeline';
import { NavCount } from './chat/live-updates';
import type { RequestsView } from './request-views';

type Request = Schemas['RequestDto'];
type Status = Schemas['RequestStatus'];

export const STATUS: Record<Status, [name: string, tone: Tone]> = {
  PENDING: ['Waiting', 'primary'],
  CHANGES: ['Changes asked for', 'warn'],
  APPROVED: ['Approved', 'good'],
  REJECTED: ['Not approved', 'bad'],
  WITHDRAWN: ['Withdrawn', 'neutral'],
};
export const StatusBadge = ({ status }: { status: Status }) => <Badge tone={STATUS[status][1]}>{STATUS[status][0]}</Badge>;

const VIEWS: Record<RequestsView, { name: string; href: string; about: string; empty: string }> = {
  waiting: { name: 'For me to decide', href: '/requests', about: 'What waits for your decision, longest first.', empty: 'Nothing waits for you.' },
  mine: { name: 'Sent by me', href: '/requests?view=mine', about: 'What you asked for, and where it stands.', empty: 'You have not asked for anything yet.' },
  decided: { name: 'Decided by me', href: '/requests?view=decided', about: 'What you approved, refused or sent back.', empty: 'You have not decided on anything yet.' },
  all: { name: 'All', href: '/requests?view=all', about: 'Every request you take part in or look after.', empty: 'No requests yet.' },
};

const useCounts = () => useQuery({ queryKey: ['requests', 'counts'], queryFn: () => api<Schemas['RequestCountsDto']>('/requests/counts'), refetchInterval: 60_000 });
export const RequestsBadge = ({ collapsed }: { collapsed: boolean }) => <NavCount n={useCounts().data?.waiting ?? 0} of="waiting" collapsed={collapsed} />;

export const useRefreshRequests = () => {
  const queries = useQueryClient();
  return () => Promise.all([queries.invalidateQueries({ queryKey: ['requests'] }), queries.invalidateQueries({ queryKey: ['files'] })]);
};

export function Requests({ view }: { view: RequestsView }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const term = useDeferredValue(search.trim());
  const key = `${view}|${term}|${status}`;
  const page = paging.key === key ? paging.page : 1;
  const counts = useCounts().data;
  const requests = useQuery({
    queryKey: ['requests', 'list', { view, term, status, page }],
    queryFn: () => api<Schemas['RequestPageDto']>('/requests', { query: { view, search: term, status: view === 'waiting' ? '' : status, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Requests and approvals" description={VIEWS[view].about} actions={<><ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} /><NewRequest trigger={<><Plus aria-hidden /> New request</>} variant="primary" /></>} />
      {counts?.changes && view !== 'mine' ? (
        <div className="mb-5">
          <Notice tone="warn">
            {counts.changes === 1 ? 'One of your requests was sent back for changes.' : `${counts.changes} of your requests were sent back for changes.`}{' '}
            <Link href="/requests?view=mine" className="font-semibold underline">
              See what is asked
            </Link>
          </Notice>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-5">
        <Panel>
          <div className="flex flex-wrap gap-4 border-b border-line p-4">
            <Field label="Find" className="min-w-56 flex-1 sm:max-w-sm">
              <Input type="search" placeholder="Title or number" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
            </Field>
            {view === 'waiting' ? null : (
              <Field label="Where it stands">
                <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">Any</option>
                  {Object.entries(STATUS).map(([value, [name]]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          <QueryView query={requests}>
            {(data) =>
              data.items.length ? (
                <>
                  <Table caption={VIEWS[view].name} head={['Request', 'Kind', 'From', 'Stands', 'Sent']}>
                    {data.items.map((r) => (
                      <tr key={r.id}>
                        <td className="min-w-56">
                          <Link href={`/requests/${r.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                            {r.title}
                          </Link>
                          <p className="text-sm text-muted">
                            #{r.number}
                            {r.amount === null ? '' : `, ${formatMoney(r.amount, r.currency!)}`}
                            {r.neededBy ? `, needed by ${formatDate(r.neededBy)}` : ''}
                          </p>
                        </td>
                        <td className="whitespace-nowrap">{r.typeName}</td>
                        <td className="whitespace-nowrap">{r.requester ? fullName(r.requester) : 'A former colleague'}</td>
                        <td className="whitespace-nowrap">
                          <StatusBadge status={r.status} />
                          {r.waitingFor && view !== 'waiting' ? <p className="mt-1 text-sm text-muted">for {fullName(r.waitingFor)}</p> : null}
                        </td>
                        <td className="whitespace-nowrap">{sinceThen(r.submittedAt)}</td>
                      </tr>
                    ))}
                  </Table>
                  <Pager {...data} noun={['request', 'requests']} onPage={(n) => setPaging({ key, page: n })} />
                </>
              ) : (
                <EmptyState title={term || status ? 'No requests match.' : VIEWS[view].empty} />
              )
            }
          </QueryView>
        </Panel>
        {view === 'waiting' ? <StandIn /> : null}
      </div>
    </>
  );
}

/** Who decides while someone is away. */
function StandIn() {
  const refresh = useRefreshRequests();
  const arranged = useQuery({ queryKey: ['requests', 'delegations'], queryFn: () => api<Schemas['DelegationsDto']>('/requests/delegations') });
  const end = useMutation({ mutationFn: (id: string) => api(`/requests/delegations/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  const today = companyToday();
  return (
    <Panel
      title="While you are away"
      actions={
        arranged.data?.candidates.length ? (
          <FormDialog
            trigger="Choose a stand-in"
            title="Choose a stand-in"
            description="They decide in your place on those days, and the history says so. They never decide on their own requests."
            submit="Arrange"
            onSubmit={async (v) => {
              await api('/requests/delegations', { method: 'POST', body: v });
              await refresh();
              toast('Arranged. They have been told.');
            }}
          >
            <Field label="Who decides for you?">
              <Select name="personId" required>
                <option value="">Choose someone</option>
                {arranged.data?.candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {fullName(p)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First day">
                <Input type="date" name="startDate" required min={today} defaultValue={today} />
              </Field>
              <Field label="Last day">
                <Input type="date" name="endDate" required min={today} />
              </Field>
            </div>
          </FormDialog>
        ) : null
      }
    >
      <FormError error={end.error} />
      <QueryView query={arranged} rows={1}>
        {({ mine, standingInFor }) => (
          <>
            {standingInFor.length ? <p className="border-b border-line px-5 py-3">Today you also decide for {standingInFor.map(fullName).join(' and ')}.</p> : null}
            {mine.length ? (
              <ul className="divide-y divide-line">
                {mine.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <span>
                      {d.person ? fullName(d.person) : 'A former colleague'}, {formatDate(d.startDate)} to {formatDate(d.endDate)}
                    </span>
                    <Button size="sm" variant="ghost" disabled={end.isPending} aria-label={`End the arrangement with ${d.person ? fullName(d.person) : 'them'}`} onClick={() => end.mutate(d.id)}>
                      End
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nobody stands in for you.">Choose someone before a holiday, so that requests do not wait.</EmptyState>
            )}
          </>
        )}
      </QueryView>
    </Panel>
  );
}

export const wordsOf = (v: FormValues, files: { id: string }[]) => ({
  title: v.title,
  details: v.details,
  amount: v.amount ? Number(v.amount) : null,
  ...(v.amount && v.currency ? { currency: v.currency } : {}),
  neededBy: v.neededBy || null,
  fileIds: files.map((f) => f.id),
});

export function NewRequest({ trigger, variant, taskRef, open, onOpenChange }: {
  trigger?: ReactNode;
  variant?: 'primary' | 'secondary';
  /** Asks about this work. */
  taskRef?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const refresh = useRefreshRequests();
  const router = useRouter();
  const files = `request:new:${taskRef ?? ''}`;
  const { ready, busy } = useUploadsOf(files);
  return (
    <FormDialog
      trigger={trigger}
      variant={variant}
      open={open}
      onOpenChange={onOpenChange}
      title={taskRef ? `Ask for approval of ${taskRef}` : 'New request'}
      submit="Send request"
      onSubmit={async (v) => {
        if (busy) throw new Error('Wait until the files have been sent.');
        const request = await api<Request>('/requests', { method: 'POST', body: { ...wordsOf(v, ready), typeId: v.typeId, taskRef: v.taskRef || null } });
        clearUploads(files, ready);
        await refresh();
        toast(`Request #${request.number} sent`);
        router.push(`/requests/${request.id}`);
      }}
    >
      <NewFields taskRef={taskRef} files={files} />
    </FormDialog>
  );
}

function NewFields({ taskRef, files }: { taskRef?: string; files: string }) {
  const types = useQuery({ queryKey: ['requests', 'types'], queryFn: () => api<Schemas['RequestTypeListDto']>('/requests/types') });
  const [typeId, setTypeId] = useState('');
  if (types.isPending) return <Loading rows={3} />;
  if (types.isError) return <FormError error={types.error} />;
  if (!types.data.total) return <Notice tone="warn">No kinds of request are set up yet. HR or an administrator can add them in the administration portal.</Notice>;
  const suggested = taskRef ? types.data.items.find((t) => t.name === 'Work approval')?.id : undefined;
  const type = types.data.items.find((t) => t.id === (typeId || suggested));
  return (
    <>
      <Field label="What do you need?" hint={type?.description}>
        <Select name="typeId" required value={type?.id ?? ''} onChange={(e) => setTypeId(e.target.value)}>
          <option value="">Choose one</option>
          {types.data.items.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      {type ? (
        <p className="text-sm text-muted">
          Decided by {type.stages.map((s) => (s.person ? fullName(s.person) : s.approver === 'LINE_MANAGER' ? 'your line manager' : 'your department head')).join(', then ')}.
          {type.confidential ? ' Only they can read it.' : ''}
        </p>
      ) : null}
      <RequestFields needsAmount={type?.needsAmount ?? false} files={files} title={taskRef ? `Approve ${taskRef}` : undefined} />
      <Field label="Task" hint="Optional. The reference of the work it is about, such as EAT-12.">
        <Input name="taskRef" maxLength={24} defaultValue={taskRef} />
      </Field>
    </>
  );
}

export function RequestFields({ request: r, needsAmount, files, title }: { request?: Request; needsAmount: boolean; files: string; title?: string }) {
  const { items } = useUploadsOf(files);
  const take = (chosen: File[]) => void addFiles(files, chosen, { most: 10 });
  return (
    <>
      <Field label="In a few words">
        <Input name="title" required minLength={3} maxLength={200} defaultValue={r?.title ?? title} />
      </Field>
      <Field label="Details" hint="What it is for, and anything that helps to decide.">
        <Textarea name="details" maxLength={10_000} rows={4} defaultValue={r?.details} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        {needsAmount ? (
          <>
            <Field label="Amount">
              <Input type="number" name="amount" required min={0.01} step={0.01} defaultValue={r?.amount ?? undefined} />
            </Field>
            <Field label="Currency">
              <Select name="currency" defaultValue={r?.currency ?? 'NGN'}>
                {(['NGN', 'USD', 'GBP', 'EUR'] as const).map((c) => (
                  <option key={c} value={c}>
                    {label(c)}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        ) : null}
        <Field label="Needed by" hint="Optional">
          <Input type="date" name="neededBy" defaultValue={r?.neededBy?.slice(0, 10)} />
        </Field>
      </div>
      <DropArea onFiles={take} className="grid justify-items-start gap-2">
        <FileButton label={items.length ? 'Add more files' : 'Add files'} onFiles={take} />
        <Uploads name={files} className="w-full" />
      </DropArea>
    </>
  );
}
