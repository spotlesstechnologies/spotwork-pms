'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDay } from '@/shared/lib/format';
import { EmptyState } from '@/shared/ui/data';
import { FormError } from '@/shared/ui/form';
import { Button, Panel } from '@/shared/ui/primitives';
import { EventPage as Shared } from '@/shared/work/events';
import { useNewNote } from './notes';

export const EventPage = ({ id }: { id: string }) => <Shared id={id} Beside={EventNotes} />;

/** The caller's own notes of this event. */
function EventNotes({ event: e }: { event: Schemas['EventDetailDto'] }) {
  const newNote = useNewNote();
  const start = useMutation({ mutationFn: () => newNote({ kind: 'MEETING', eventId: e.id, title: `${e.title}, ${formatDay(companyToday())}`.slice(0, 200), text: 'Decided:\n\nTo do:' }) });
  const notes = useQuery({ queryKey: ['notes', 'list', { eventId: e.id }], queryFn: () => api<Schemas['NotePageDto']>('/notes', { query: { eventId: e.id, pageSize: 20 } }) });
  return (
    <Panel title="My notes" actions={<Button size="sm" variant="secondary" busy={start.isPending} onClick={() => start.mutate()}>Write notes</Button>}>
      <FormError error={start.error} />
      {notes.data?.items.length ? (
        <ul className="divide-y divide-line">
          {notes.data.items.map((n) => (
            <li key={n.id}>
              <Link href={`/notes/${n.id}`} className="block px-5 py-3 font-medium break-words hover:bg-sunken">
                {n.title || 'Without a title'}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No notes yet.">Only you see them, until you share them.</EmptyState>
      )}
    </Panel>
  );
}
