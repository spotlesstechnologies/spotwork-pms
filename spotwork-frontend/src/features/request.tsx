'use client';

import { useQuery } from '@tanstack/react-query';
import { Check, CircleDashed, CornerUpLeft, X } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, formatDateTime, formatMoney, fullName } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { useUploadsOf, clearUploads } from '@/shared/lib/uploads';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Textarea } from '@/shared/ui/form';
import { FileList } from '@/shared/ui/files';
import { FormDialog } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Facts, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { RequestFields, StatusBadge, useRefreshRequests, wordsOf } from './requests';

type Request = Schemas['RequestDto'];
type Event = Schemas['RequestEventDto'];
type Person = Schemas['PersonRefDto'] | null;
const nameOf = (p: Person) => (p ? fullName(p) : 'A former colleague');

const DONE: Record<Event['action'], (e: Event) => string> = {
  SUBMITTED: () => 'sent the request',
  RESUBMITTED: () => 'changed it and sent it again',
  APPROVED: (e) => `approved${inPlaceOf(e)}`,
  REJECTED: (e) => `did not approve${inPlaceOf(e)}`,
  CHANGES: (e) => `asked for changes${inPlaceOf(e)}`,
  ESCALATED: (e) => `passed it up to ${nameOf(e.other)}`,
  REASSIGNED: (e) => `gave it to ${nameOf(e.other)}`,
  COMMENTED: () => 'wrote',
  WITHDRAWN: () => 'withdrew the request',
};
const inPlaceOf = (e: Event) => (e.other ? `, in the place of ${fullName(e.other)}` : '');
const STEP = {
  WAITING: [CircleDashed, 'text-muted', 'Not decided yet'],
  APPROVED: [Check, 'text-good', 'Approved'],
  REJECTED: [X, 'text-bad', 'Not approved'],
  CHANGES: [CornerUpLeft, 'text-warn', 'Changes asked for'],
} as const;

export function RequestPage({ id }: { id: string }) {
  const request = useQuery({ queryKey: ['requests', 'one', id], queryFn: () => api<Request>(`/requests/${id}`) });
  return <QueryView query={request}>{(r) => <RequestView request={r} />}</QueryView>;
}

const Note = ({ required, text = 'What should they know?' }: { required?: boolean; text?: string }) => (
  <Field label={text} hint={required ? undefined : 'Optional'}>
    <Textarea name="note" required={required} minLength={required ? 3 : undefined} maxLength={5000} />
  </Field>
);

function RequestView({ request: r }: { request: Request }) {
  const me = useMe();
  const refresh = useRefreshRequests();
  const act = async (path: string, body: object, done: string) => {
    try {
      await api(`/requests/${r.id}/${path}`, { method: 'POST', body });
      toast(done);
    } finally {
      // Refused because it changed meanwhile: the page then shows what it became.
      await refresh();
    }
  };
  const version = r.version;
  return (
    <>
      <p className="mb-4 text-sm">
        <Link href="/requests" className="font-medium text-primary underline">
          Requests and approvals
        </Link>
      </p>
      <PageHeader
        title={r.title}
        description={`#${r.number}, ${r.typeName}, from ${nameOf(r.requester)}`}
        actions={
          <>
            {r.canResubmit ? <Resubmit request={r} send={act} /> : null}
            {r.canEscalate ? (
              <FormDialog trigger="Pass up" title="Pass it to the next manager up" description={`${nameOf(r.waitingFor)} no longer decides on it. Their manager does.`} submit="Pass up" onSubmit={({ note }) => act('escalate', { note, version }, 'Passed up')}>
                <Note required text="Why?" />
              </FormDialog>
            ) : null}
            {r.canReassign ? (
              <FormDialog trigger="Give to someone else" title="Give it to someone else" description="For when the approver is away or has left." submit="Give" onSubmit={({ personId, note }) => act('reassign', { personId, note, version }, 'Given to someone else')}>
                <PersonPicker name="personId" label="Who should decide?" required exclude={[r.requester?.id ?? '', r.waitingFor?.id ?? '']} />
                <Note required text="Why?" />
              </FormDialog>
            ) : null}
            {r.canWithdraw ? <ConfirmButton trigger="Withdraw" title="Withdraw this request?" description="Nobody decides on it any more. Its history is kept." confirm="Withdraw" onConfirm={() => act('withdraw', {}, 'Request withdrawn')} /> : null}
          </>
        }
      />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 grid-cols-1 gap-5">
          {r.status === 'CHANGES' && r.requester?.id === me.id && r.purpose !== 'GENERAL' ? (
            <Notice tone="warn">
              Changes were asked for.{' '}
              {r.purpose === 'ATTENDANCE' ? (
                'Withdraw this one, then correct the day again under Attendance.'
              ) : (
                <Link href={r.purpose === 'LEAVE' ? '/leave' : '/attendance?view=timesheet'} className="font-semibold underline">
                  Change it and send it again
                </Link>
              )}
            </Notice>
          ) : null}
          {r.canDecide ? (
            <Panel title="Your decision">
              <div className="grid gap-4 p-5">
                {r.standingInFor ? <Notice>You decide in the place of {fullName(r.standingInFor)}.</Notice> : null}
                <div className="flex flex-wrap gap-2">
                  <FormDialog trigger="Approve" variant="primary" title="Approve this request?" submit="Approve" onSubmit={({ note }) => act('decision', { decision: 'APPROVE', note, version }, 'Approved')}>
                    <Note />
                  </FormDialog>
                  <FormDialog trigger="Ask for changes" title="Ask for changes" description="It goes back to them, and comes to you again once it is changed." submit="Send back" onSubmit={({ note }) => act('decision', { decision: 'CHANGES', note, version }, 'Sent back')}>
                    <Note required text="What should change?" />
                  </FormDialog>
                  <FormDialog trigger="Do not approve" title="Do not approve" description="This ends the request. They are told why." submit="Do not approve" onSubmit={({ note }) => act('decision', { decision: 'REJECT', note, version }, 'Not approved')}>
                    <Note required text="Why not?" />
                  </FormDialog>
                </div>
              </div>
            </Panel>
          ) : null}
          <Panel title="Details">{r.details ? <p className="p-5 break-words whitespace-pre-wrap">{r.details}</p> : <EmptyState title="Nothing more was written." />}</Panel>
          {r.files.length ? (
            <Panel title={`Files, ${r.files.length}`}>
              <FileList label="Files" files={r.files} />
            </Panel>
          ) : null}
          <Panel
            title="History"
            actions={
              <FormDialog trigger="Write a note" title="Write a note" description="Everyone who can open this request can read it." submit="Add note" onSubmit={({ note }) => act('notes', { note }, 'Note added')}>
                <Field label="Note">
                  <Textarea name="note" required maxLength={5000} />
                </Field>
              </FormDialog>
            }
          >
            <ol aria-label="History" className="divide-y divide-line">
              {r.history.map((e) => (
                <li key={e.id} className="px-5 py-3">
                  <p>
                    <span className="font-medium">{nameOf(e.actor)}</span> {DONE[e.action](e)}
                  </p>
                  {e.note ? <p className="mt-1 break-words whitespace-pre-wrap">{e.note}</p> : null}
                  <p className="mt-0.5 text-sm text-muted">{formatDateTime(e.createdAt)}</p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-5 max-lg:order-first">
          <Panel title="Where it stands">
            <p className="px-5 pt-4">
              <StatusBadge status={r.status} />
            </p>
            <ol aria-label="Stages" className="grid gap-3 p-5">
              {r.steps.map((s, i) => {
                const [Icon, tone, words] = STEP[s.state];
                return (
                  <li key={i} className="flex gap-3">
                    <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${tone}`} />
                    <div className="min-w-0">
                      <p className="font-medium">{s.name}</p>
                      <p className="text-sm text-muted">
                        {nameOf(s.approver)}. {words}
                        {s.decidedBy && s.decidedBy.id !== s.approver?.id ? ` by ${fullName(s.decidedBy)}` : ''}
                        {s.decidedAt ? `, ${formatDate(s.decidedAt)}` : ''}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Panel>
          <Panel title="About">
            <div className="lg:[&_dl]:grid-cols-1">
              <Facts
                items={[
                  ...(r.amount === null ? [] : ([['Amount', formatMoney(r.amount, r.currency!)]] as [string, ReactNode][])),
                  ['Needed by', r.neededBy ? formatDate(r.neededBy) : null],
                  ...(r.task
                    ? ([['Work', <Link key="t" href={`/tasks/${r.task.ref}`} className="text-primary underline">{r.task.ref}, {r.task.title}</Link>]] as [string, ReactNode][])
                    : []),
                  ['Sent', formatDateTime(r.submittedAt)],
                  ['Who can read it', r.confidential ? 'Only those taking part' : 'Those taking part, and those who look after requests'],
                ]}
              />
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

function Resubmit({ request: r, send }: { request: Request; send: (path: string, body: object, done: string) => Promise<void> }) {
  const files = `request:${r.id}`;
  const { ready, busy } = useUploadsOf(files);
  return (
    <FormDialog
      trigger="Change and send again"
      variant="primary"
      title="Change your request"
      description="It goes through every stage again. Files already added stay."
      submit="Send again"
      onSubmit={async (v) => {
        if (busy) throw new Error('Wait until the files have been sent.');
        await send('resubmit', wordsOf(v, ready), 'Sent again');
        clearUploads(files, ready);
      }}
    >
      <RequestFields request={r} needsAmount={r.amount !== null} files={files} />
    </FormDialog>
  );
}
