'use client';

import { useMutation } from '@tanstack/react-query';
import { Pencil, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { fullName } from '@/shared/lib/format';
import { EmptyState } from '@/shared/ui/data';
import { Checkbox, Field, FormError, Input } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button, Panel } from '@/shared/ui/primitives';
import { useRefreshWork } from './task-form';

export function Checklist({ task }: { task: Schemas['TaskDto'] }) {
  const refresh = useRefreshWork();
  const [text, setText] = useState('');
  // Shows a tick at once, and the truth when the answer arrives.
  const [turned, setTurned] = useState<{ id: string; done: boolean } | null>(null);
  const path = `/tasks/${task.id}/checklist`;
  const add = useMutation({
    mutationFn: () => api(path, { method: 'POST', body: { text } }),
    onSuccess: async () => {
      setText('');
      await refresh();
    },
  });
  const turn = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => api(`${path}/${id}`, { method: 'PATCH', body: { done } }),
    onSettled: async () => {
      await refresh();
      setTurned(null);
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`${path}/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate();
  };
  const isDone = (i: Schemas['ChecklistItemDto']) => (turned?.id === i.id ? turned.done : i.done);
  return (
    <Panel title={task.checklistCount ? `Checklist, ${task.checklistDone} of ${task.checklistCount} done` : 'Checklist'}>
      <FormError error={turn.error ?? remove.error} />
      {task.checklist.length ? (
        <ul aria-label="Checklist" className="px-5 py-2.5">
          {task.checklist.map((i) => (
            <li key={i.id} className="flex items-start gap-1">
              <div className="min-w-0 flex-1 break-words">
                <Checkbox
                  checked={isDone(i)}
                  disabled={!task.canEdit}
                  onChange={(e) => {
                    const next = { id: i.id, done: e.target.checked };
                    setTurned(next);
                    turn.mutate(next);
                  }}
                  label={<span className={cn(isDone(i) && 'text-muted line-through')}>{i.text}</span>}
                  hint={i.done && i.doneBy ? fullName(i.doneBy) : undefined}
                />
              </div>
              {task.canEdit ? (
                <>
                  <FormDialog
                    variant="ghost"
                    trigger={<Pencil aria-hidden />}
                    label={`Change ${i.text}`}
                    title="Change this item"
                    submit="Save"
                    onSubmit={async (values) => {
                      await api(`${path}/${i.id}`, { method: 'PATCH', body: values });
                      await refresh();
                    }}
                  >
                    <Field label="Item">
                      <Input name="text" required maxLength={200} defaultValue={i.text} />
                    </Field>
                  </FormDialog>
                  <Button variant="ghost" size="sm" aria-label={`Remove ${i.text}`} disabled={remove.isPending} onClick={() => remove.mutate(i.id)}>
                    <X aria-hidden />
                  </Button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : task.canEdit ? null : (
        <EmptyState title="No checklist." />
      )}
      {task.canEdit ? (
        <form onSubmit={submit} className={cn('grid gap-3 p-5', task.checklist.length > 0 && 'border-t border-line')}>
          <FormError error={add.error} />
          <div className="flex items-end gap-3">
            <Field label="New item" className="flex-1">
              <Input required maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            <Button type="submit" variant="secondary" busy={add.isPending}>
              Add item
            </Button>
          </div>
        </form>
      ) : null}
    </Panel>
  );
}
