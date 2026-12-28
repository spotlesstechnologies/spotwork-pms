'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Avatar, Badge, Button, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { AddMark, useRefreshGoals } from '@/shared/work/goal-parts';

const VIEWS = { THANKS: ['Thanks', 'Nobody has been thanked here yet. Be the first.'], RECEIVED: ['For me', 'Nobody has written to you yet.'], GIVEN: ['From me', 'You have not written to anyone yet.'] } as const;
type View = keyof typeof VIEWS;

export function Feedback() {
  const refresh = useRefreshGoals();
  const [view, setView] = useState<View>('THANKS');
  const [page, setPage] = useState(1);
  const feedback = useQuery({
    queryKey: ['performance', 'feedback', { view, page }],
    queryFn: () => api<Schemas['FeedbackPageDto']>('/performance/feedback', { query: { view, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel
      title={VIEWS[view][0]}
      actions={
        <div role="group" aria-label="Which feedback" className="flex gap-1">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Button
              key={v}
              size="sm"
              variant={view === v ? 'primary' : 'secondary'}
              aria-pressed={view === v}
              onClick={() => {
                setView(v);
                setPage(1);
              }}
            >
              {VIEWS[v][0]}
            </Button>
          ))}
        </div>
      }
    >
      <QueryView query={feedback}>
        {(data) =>
          data.items.length ? (
            <>
              <ul aria-label={VIEWS[view][0]} className="divide-y divide-line">
                {data.items.map((f) => (
                  <li key={f.id} className="flex gap-4 p-5">
                    <Avatar person={f.to} tinted />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span>
                          <strong>{f.from ? fullName(f.from) : 'A former colleague'}</strong> to <strong>{fullName(f.to)}</strong>
                        </span>
                        <span className="text-sm text-muted">{formatDate(f.createdAt)}</span>
                        {f.public ? null : <Badge>Private</Badge>}
                      </p>
                      <p className="mt-1.5 break-words whitespace-pre-wrap">{f.body}</p>
                    </div>
                    {f.canDelete ? (
                      <ConfirmButton
                        trigger="Delete"
                        label={`Delete what you wrote to ${fullName(f.to)}`}
                        variant="ghost"
                        title="Delete this?"
                        description="They can no longer read it."
                        confirm="Delete"
                        onConfirm={async () => {
                          await api(`/performance/feedback/${f.id}`, { method: 'DELETE' });
                          await refresh();
                        }}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
              <Pager {...data} noun={['message', 'messages']} onPage={setPage} />
            </>
          ) : (
            <EmptyState title={VIEWS[view][1]} />
          )
        }
      </QueryView>
    </Panel>
  );
}

export function GiveFeedback({ to }: { to?: Schemas['PersonRefDto'] }) {
  const me = useMe();
  const refresh = useRefreshGoals();
  return (
    <FormDialog
      trigger={to ? 'Give feedback' : <AddMark>Give feedback</AddMark>}
      variant={to ? 'secondary' : 'primary'}
      title={to ? `Feedback for ${fullName(to)}` : 'Give feedback'}
      submit="Send"
      onSubmit={async (v) => {
        await api('/performance/feedback', { method: 'POST', body: { toId: to?.id ?? v.toId, body: v.body, public: v.public === 'yes' } });
        await refresh();
        toast('Sent');
      }}
    >
      {to ? null : <PersonPicker name="toId" label="To" required exclude={[me.id]} />}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Who can read it?</legend>
        <label className="flex items-start gap-3">
          <input type="radio" name="public" value="yes" defaultChecked={!to} className="mt-1 size-4 accent-primary" />
          <span>
            Their colleagues too<span className="block text-sm text-muted">To say thank you in the open.</span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input type="radio" name="public" value="no" defaultChecked={Boolean(to)} className="mt-1 size-4 accent-primary" />
          <span>
            Only the two of you<span className="block text-sm text-muted">Not their manager, not HR.</span>
          </span>
        </label>
      </fieldset>
      <Field label="What do you want to say?">
        <Textarea name="body" required minLength={2} maxLength={2000} rows={4} />
      </Field>
    </FormDialog>
  );
}
