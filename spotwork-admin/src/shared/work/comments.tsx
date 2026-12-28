'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { formatDateTime, fullName } from '../lib/format';
import { useMe } from '../lib/session';
import { EmptyState, QueryView } from '../ui/data';
import { ConfirmButton } from '../ui/dialog';
import { Field, FormError } from '../ui/form';
import { Avatar, Badge, Button, Panel } from '../ui/primitives';
import { mentioned, pieces } from './mention';
import { MentionBox } from './mention-box';
import { useRefreshWork } from './task-form';

type Member = Schemas['ProjectMemberDto'];

export function Comments({ task, members }: { task: Schemas['TaskDto']; members: Member[] }) {
  const refresh = useRefreshWork();
  const me = useMe();
  const others = members.filter((m) => m.id !== me.id);
  const [body, setBody] = useState('');
  const add = useMutation({
    mutationFn: () => api(`/tasks/${task.id}/comments`, { method: 'POST', body: { body, mentionIds: mentioned(body, others).map((m) => m.id) } }),
    onSuccess: async () => {
      setBody('');
      await refresh();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate();
  };
  return (
    <Panel title="Comments">
      {task.comments.length ? (
        <ul className="divide-y divide-line">
          {task.comments.map((c) => (
            <li key={c.id} className="flex gap-3 px-5 py-4">
              {c.author && !c.automation ? <Avatar person={c.author} /> : null}
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{c.automation ? `The automation ${c.automation}` : c.author ? fullName(c.author) : 'Former colleague'}</span>{' '}
                  <span className="text-muted">{formatDateTime(c.createdAt)}</span>
                </p>
                <p className="mt-1 break-words whitespace-pre-wrap">
                  {pieces(c.body, c.mentions).map((part, i) =>
                    part.mention ? (
                      <strong key={i} className="rounded bg-primary-soft px-1 font-semibold text-primary dark:text-ink">
                        {part.text}
                      </strong>
                    ) : (
                      part.text
                    ),
                  )}
                </p>
              </div>
              {c.canDelete ? (
                <ConfirmButton
                  variant="ghost"
                  trigger="Delete"
                  label={`Delete comment by ${c.author ? fullName(c.author) : 'a former colleague'}`}
                  title="Delete this comment?"
                  description="It will be removed for everyone. The history will show that a comment was deleted."
                  confirm="Delete comment"
                  onConfirm={async () => {
                    await api(`/tasks/${task.id}/comments/${c.id}`, { method: 'DELETE' });
                    await refresh();
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No comments yet." />
      )}
      {task.canEdit ? (
        <form onSubmit={submit} className="grid justify-items-end gap-3 border-t border-line p-5">
          <Field label="Add a comment" hint="Type @ to mention someone in this project." className="w-full">
            <MentionBox people={others} value={body} onChange={setBody} maxLength={10000} />
          </Field>
          <FormError error={add.error} />
          <Button type="submit" busy={add.isPending}>
            Comment
          </Button>
        </form>
      ) : null}
    </Panel>
  );
}

/** Opening a task is what marks its mentions as seen. */
export function useSeeMentions(task: Schemas['TaskDto']) {
  const queries = useQueryClient();
  const me = useMe();
  const newest = task.comments.findLast((c) => c.mentions.some((m) => m.id === me.id))?.id;
  useEffect(() => {
    if (!newest) return;
    api(`/tasks/${task.id}/mentions/seen`, { method: 'POST' })
      .then(() => queries.invalidateQueries({ queryKey: ['mentions'] }))
      // It stays marked as new, and is tried again next time.
      .catch(() => undefined);
  }, [task.id, newest, queries]);
}

export function MentionsPanel() {
  const mentions = useQuery({
    queryKey: ['mentions'],
    queryFn: () => api<Schemas['MentionPageDto']>('/tasks/mentions', { query: { pageSize: 5 } }),
  });
  return (
    <Panel title={mentions.data?.unseen ? `Mentions, ${mentions.data.unseen} new` : 'Mentions'}>
      <QueryView query={mentions} rows={2}>
        {({ items }) =>
          items.length ? (
            <ul className="divide-y divide-line">
              {items.map((m) => (
                <li key={m.commentId} className="px-5 py-3.5">
                  <p className="flex items-start justify-between gap-2">
                    <Link href={`/tasks/${m.taskRef}`} className="min-w-0 font-medium break-words hover:underline">
                      {m.taskTitle}
                    </Link>
                    {m.seen ? null : <Badge tone="primary">New</Badge>}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-sm break-words">{m.excerpt}</p>
                  <p className="mt-0.5 text-sm text-muted">
                    {m.author ? fullName(m.author) : 'A former colleague'}, {formatDateTime(m.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nobody has mentioned you yet." />
          )
        }
      </QueryView>
    </Panel>
  );
}
