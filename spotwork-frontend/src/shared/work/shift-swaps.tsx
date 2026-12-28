'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { formatDay, fullName } from '../lib/format';
import { useMe } from '../lib/session';
import { QueryView, Table } from '../ui/data';
import { ConfirmButton } from '../ui/dialog';
import { Field, Select, Textarea } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { Badge, Notice, Panel, type Tone } from '../ui/primitives';
import { toast } from '../ui/toast';
import { shiftHours } from './work-time';

type Shift = Schemas['ShiftDto'];
type Swap = Schemas['ShiftSwapDto'];

export const SHIFT_WARNINGS: Record<Schemas['ShiftWarning'], string> = { LEAVE: 'On leave that day', HOLIDAY: 'Public holiday', REST: 'Less than 11 hours of rest' };
const inWords = (s: Shift) => `${s.name}, ${formatDay(s.day)}, ${shiftHours(s)}`;
const isOpen = (s: Swap) => s.state === 'ASKED' || s.state === 'ACCEPTED';

export const useMySwaps = () => useQuery({ queryKey: ['shifts', 'swaps', 'mine'], queryFn: () => api<Schemas['MySwapsDto']>('/shifts/swaps/mine') });

function useSend() {
  const queries = useQueryClient();
  return async (path: string, body: object, done: string) => {
    try {
      await api(`/shifts/${path}`, { method: 'POST', body });
      toast(done);
    } finally {
      // Refused, it may be because someone else was quicker.
      await queries.invalidateQueries({ queryKey: ['shifts'] });
    }
  };
}

/** Asks a colleague to take a shift of one's own. */
export function AskSwap({ shift }: { shift: Shift }) {
  const send = useSend();
  const [open, setOpen] = useState(false);
  return (
    <FormDialog
      trigger="Swap"
      label={`Swap ${inWords(shift)}`}
      title="Ask a colleague to take this shift"
      description={`${inWords(shift)}. It stays yours until your colleague agrees and whoever plans says yes.`}
      submit="Ask"
      onOpenChange={setOpen}
      onSubmit={async ({ userId, returnShiftId, note }) => {
        if (!userId) throw new Error('Choose a colleague.');
        await send(`${shift.id}/swap`, { userId, returnShiftId: returnShiftId || undefined, note }, 'Asked. You are told when they answer.');
      }}
    >
      {open ? <SwapFields shift={shift} /> : null}
    </FormDialog>
  );
}

function SwapFields({ shift }: { shift: Shift }) {
  const [userId, setUserId] = useState('');
  const colleagues = useQuery({ queryKey: ['shifts', shift.id, 'colleagues'], queryFn: () => api<Schemas['ShiftColleaguesDto']>(`/shifts/${shift.id}/colleagues`) });
  return (
    <QueryView query={colleagues} rows={3}>
      {({ items }) => {
        if (!items.length) return <Notice>Nobody else works in the same place. Ask your manager instead.</Notice>;
        const theirs = items.find((i) => i.person.id === userId)?.shifts ?? [];
        return (
          <div className="grid gap-4">
            <Field label="Colleague">
              <Select name="userId" required value={userId} onChange={(e) => setUserId(e.target.value)}>
                <option value="">Choose</option>
                {items.map(({ person: p }) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
              </Select>
            </Field>
            <Field label="You take in return" hint={userId && !theirs.length ? 'They have no coming shifts that you could take.' : undefined}>
              <Select name="returnShiftId" key={userId} disabled={!theirs.length}>
                <option value="">Nothing, they only take mine</option>
                {theirs.map((s) => <option key={s.id} value={s.id}>{inWords(s)}</option>)}
              </Select>
            </Field>
            <Field label="Note" hint="Read by your colleague, and by whoever decides.">
              <Textarea name="note" rows={2} maxLength={300} />
            </Field>
          </div>
        );
      }}
    </QueryView>
  );
}

const ENDED: Record<Exclude<Swap['state'], 'ASKED' | 'ACCEPTED'>, [string, Tone]> = {
  APPROVED: ['Swapped', 'good'],
  DECLINED: ['Declined', 'neutral'],
  REFUSED: ['Not agreed', 'bad'],
  WITHDRAWN: ['Taken back', 'neutral'],
  LAPSED: ['Off, the plan changed', 'neutral'],
};

/** What one asked for and was asked, until two weeks after it ended. */
export function MySwaps({ swaps }: { swaps: Swap[] }) {
  const me = useMe();
  if (!swaps.length) return null;
  return (
    <Panel title="Swaps" note="A shift changes hands once whoever plans has agreed">
      <Table caption="Swaps of shifts" head={['Who', 'Shift', 'In return', 'State', { name: 'Answer', cell: <span className="sr-only">Answer</span> }]}>
        {swaps.map((s) => {
          const mine = s.from.id === me.id;
          return (
            <tr key={s.id}>
              <td className="min-w-44">
                <span className="font-medium">{mine ? `You asked ${fullName(s.to)}` : `${fullName(s.from)} asks you`}</span>
                {s.note ? <span className="block text-sm text-muted">{s.note}</span> : null}
              </td>
              <td className="min-w-44">{inWords(s.shift)}</td>
              <td className="min-w-44">{s.returnShift ? inWords(s.returnShift) : <span className="text-muted">Nothing</span>}</td>
              <td>
                {isOpen(s) ? (
                  <Badge tone="warn">{s.state === 'ACCEPTED' ? 'Waits for whoever plans' : mine ? 'Waits for an answer' : 'Waits for you'}</Badge>
                ) : (
                  <Badge tone={ENDED[s.state as keyof typeof ENDED][1]}>{ENDED[s.state as keyof typeof ENDED][0]}</Badge>
                )}
                {s.reason ? <span className="mt-1 block text-sm text-muted">{s.reason}</span> : null}
              </td>
              <td>{isOpen(s) ? <Answer swap={s} mine={mine} /> : null}</td>
            </tr>
          );
        })}
      </Table>
    </Panel>
  );
}

function Answer({ swap: s, mine }: { swap: Swap; mine: boolean }) {
  const send = useSend();
  if (mine) {
    return (
      <ConfirmButton trigger="Take back" label={`Take back: ${inWords(s.shift)}`} title="Take back this swap?" description={`${fullName(s.to)} is told. The shift stays yours.`} confirm="Take back" tone="primary" onConfirm={() => send(`swaps/${s.id}/withdraw`, {}, 'Taken back')} />
    );
  }
  return (
    <div className="flex gap-2">
      {s.state === 'ASKED' ? (
        <ConfirmButton
          trigger="Agree"
          label={`Agree: ${inWords(s.shift)}`}
          title="Take this shift?"
          description={`${inWords(s.shift)}.${s.returnShift ? ` ${fullName(s.from)} takes yours: ${inWords(s.returnShift)}.` : ''} It is settled once whoever plans agrees.`}
          confirm="Agree"
          tone="primary"
          onConfirm={() => send(`swaps/${s.id}/answer`, { accept: true }, 'Agreed. It waits for whoever plans.')}
        />
      ) : null}
      <ConfirmButton trigger="Decline" variant="ghost" label={`Decline: ${inWords(s.shift)}`} title="Decline this swap?" description={`${fullName(s.from)} is told, without a reason.`} confirm="Decline" tone="primary" onConfirm={() => send(`swaps/${s.id}/answer`, { accept: false }, 'Declined')} />
    </div>
  );
}

/** For whoever plans for both. Of every week, so that none is missed. */
export function SwapsToDecide() {
  const swaps = useQuery({ queryKey: ['shifts', 'swaps', 'decide'], queryFn: () => api<Schemas['SwapsToDecideDto']>('/shifts/swaps') });
  const send = useSend();
  if (swaps.isError) return <Notice tone="bad">Swaps of shifts could not be loaded.</Notice>;
  if (!swaps.data?.total) return null;
  return (
    <Panel title="Swaps to decide" note="Both have agreed. Nothing changes until you say yes.">
      <Table caption="Swaps to decide" head={['Shift', 'In return', 'Note', { name: 'Decide', cell: <span className="sr-only">Decide</span> }]}>
        {swaps.data.items.map((s) => (
          <tr key={s.id}>
            <td className="min-w-52">
              <Move shift={s.shift} from={s.from} to={s.to} warnings={s.warnings} />
            </td>
            <td className="min-w-52">{s.returnShift ? <Move shift={s.returnShift} from={s.to} to={s.from} warnings={s.returnWarnings} /> : <span className="text-muted">Nothing</span>}</td>
            <td className="min-w-40">{s.note}</td>
            <td>
              <div className="flex gap-2">
                <ConfirmButton
                  trigger="Agree"
                  label={`Agree to the swap of ${fullName(s.from)} and ${fullName(s.to)}`}
                  title="Agree to this swap?"
                  description={`${fullName(s.to)} works ${inWords(s.shift)}.${s.returnShift ? ` ${fullName(s.from)} works ${inWords(s.returnShift)}.` : ''} Both are told.`}
                  confirm="Agree"
                  tone="primary"
                  onConfirm={() => send(`swaps/${s.id}/decide`, { approve: true }, 'The shifts were swapped')}
                />
                <FormDialog
                  trigger="Refuse"
                  variant="ghost"
                  label={`Refuse the swap of ${fullName(s.from)} and ${fullName(s.to)}`}
                  title="Refuse this swap?"
                  description="The shifts stay as they are. Both are told."
                  submit="Refuse"
                  onSubmit={({ reason }) => send(`swaps/${s.id}/decide`, { approve: false, reason }, 'Refused')}
                >
                  <Field label="Why" hint="Optional. Both can read it.">
                    <Textarea name="reason" rows={2} maxLength={300} />
                  </Field>
                </FormDialog>
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </Panel>
  );
}

function Move({ shift, from, to, warnings }: { shift: Shift; from: Schemas['PersonRefDto']; to: Schemas['PersonRefDto']; warnings: Schemas['ShiftWarning'][] }) {
  return (
    <>
      <span className="block font-medium">{inWords(shift)}</span>
      <span className="block text-sm text-muted">From {fullName(from)} to {fullName(to)}</span>
      {warnings.map((w) => (
        <span key={w} className="mt-1 flex items-start gap-1 text-sm text-warn">
          <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" /> {fullName(to)}: {SHIFT_WARNINGS[w].toLowerCase()}
        </span>
      ))}
    </>
  );
}
