'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { formatDateTime, fullName, plural } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, FormError, Textarea } from '@/shared/ui/form';
import { Avatar, Badge, Button, Panel } from '@/shared/ui/primitives';
import { mentionAt, mentioned, pieces, suggest } from './mention';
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
              {c.author ? <Avatar person={c.author} /> : null}
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{c.author ? fullName(c.author) : 'Former colleague'}</span>{' '}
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
            <MentionBox people={others} value={body} onChange={setBody} />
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

/** A text box that offers names after an "@". Arrow keys choose, Enter or Tab accepts, Escape closes. */
function MentionBox({ people, value, onChange }: { people: Member[]; value: string; onChange: (value: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [chosen, setChosen] = useState(0);
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const at = mentionAt(value, caret);
  const options = at && at.start !== closedAt ? suggest(people, at.query) : [];
  const active = Math.min(chosen, options.length - 1);

  const accept = (person: Member) => {
    if (!at) return;
    const name = `@${fullName(person)} `;
    onChange(value.slice(0, at.start) + name + value.slice(caret));
    const end = at.start + name.length;
    setCaret(end);
    // After React has written the new text.
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(end, end);
    });
  };
  const keys = (event: KeyboardEvent) => {
    if (!options.length || !at) return;
    if (event.key === 'ArrowDown') setChosen((active + 1) % options.length);
    else if (event.key === 'ArrowUp') setChosen((active + options.length - 1) % options.length);
    else if (event.key === 'Enter' || event.key === 'Tab') accept(options[active]!);
    else if (event.key === 'Escape') setClosedAt(at.start);
    else return;
    event.preventDefault();
  };
  return (
    <div className="relative">
      <Textarea
        ref={box}
        required
        maxLength={10000}
        value={value}
        aria-autocomplete="list"
        aria-controls={options.length ? listId : undefined}
        aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart);
          setChosen(0);
          if (!mentionAt(e.target.value, e.target.selectionStart)) setClosedAt(null);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onBlur={() => setClosedAt(at?.start ?? null)}
        onKeyDown={keys}
      />
      <p role="status" className="sr-only">
        {options.length ? `${plural(options.length, 'name')} to choose from` : ''}
      </p>
      {options.length ? (
        <ul id={listId} role="listbox" aria-label="People to mention" className="absolute top-full left-0 z-20 mt-1 w-72 max-w-full rounded-lg border border-line bg-raised p-1.5 shadow-xl">
          {options.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keeps the text box focused, so that nothing closes before the click lands.
              onMouseDown={(e) => {
                e.preventDefault();
                accept(p);
              }}
              onMouseEnter={() => setChosen(i)}
              className={cn('flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5', i === active && 'bg-sunken')}
            >
              <Avatar person={p} className="size-7 text-xs" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{fullName(p)}</span>
                <span className="block truncate text-sm text-muted">{p.jobTitle}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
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
