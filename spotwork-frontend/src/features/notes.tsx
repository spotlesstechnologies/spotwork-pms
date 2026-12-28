'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Bookmark as BookmarkIcon, ExternalLink, Pin, Plus, Users, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDateTime, fullName, plural, sinceThen } from '@/shared/lib/format';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Button, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ViewSwitch } from '@/shared/work/timeline';
import type { NotesView } from './note-views';

export const NOTE_KINDS: Record<Schemas['NoteKind'], string> = { NOTE: 'Note', MEETING: 'Meeting notes', IDEA: 'Idea' };
const VIEWS: Record<NotesView, { name: string; href: string; about: string; empty: string }> = {
  mine: { name: 'Mine', href: '/notes', about: 'Only you can read them, until you share one.', empty: 'No notes yet.' },
  shared: { name: 'Shared with me', href: '/notes?view=shared', about: 'Notes that colleagues let you read.', empty: 'Nobody has shared a note with you.' },
  bookmarks: { name: 'Bookmarks', href: '/notes?view=bookmarks', about: 'Places you want to find again.', empty: 'No bookmarks yet.' },
  bin: { name: 'Bin', href: '/notes?view=bin', about: 'Notes you deleted. Delete one here and it is gone for good.', empty: 'The bin is empty.' },
};

export const useRefreshNotes = () => {
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: ['notes'] });
};
export const useNotebooks = () => useQuery({ queryKey: ['notes', 'notebooks'], queryFn: () => api<Schemas['NotebookListDto']>('/notes/notebooks') });

/** Begins a note and opens it. */
export function useNewNote() {
  const router = useRouter();
  const refresh = useRefreshNotes();
  return async (body: Partial<Schemas['CreateNoteDto']> = {}) => {
    const note = await api<Schemas['NoteDto']>('/notes', { method: 'POST', body });
    await refresh();
    router.push(`/notes/${note.id}`);
  };
}

export function Notes({ view }: { view: NotesView }) {
  const newNote = useNewNote();
  const start = useMutation({ mutationFn: newNote });
  return (
    <>
      <PageHeader
        title="My notes"
        description={VIEWS[view].about}
        actions={
          <>
            <ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} />
            <Button busy={start.isPending} onClick={() => start.mutate({})}>
              <Plus aria-hidden /> New note
            </Button>
          </>
        }
      />
      <FormError error={start.error} />
      {view === 'bookmarks' ? <Bookmarks /> : <NoteList key={view} view={view} />}
    </>
  );
}

function NoteList({ view }: { view: 'mine' | 'shared' | 'bin' }) {
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [notebookId, setNotebookId] = useState('');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const term = useDeferredValue(search.trim());
  const key = [term, kind, notebookId].join('|');
  const page = paging.key === key ? paging.page : 1;
  const notebooks = useNotebooks();
  const notes = useQuery({
    queryKey: ['notes', 'list', { view, term, kind, notebookId, page }],
    queryFn: () => api<Schemas['NotePageDto']>('/notes', { query: { view, search: term, kind, notebookId, page, pageSize: 24 } }),
    placeholderData: keepPreviousData,
  });
  const mine = view === 'mine';
  const names = new Map(notebooks.data?.items.map((n) => [n.id, n.name]));
  return (
    <>
      {mine ? <QuickNote notebookId={notebookId} /> : null}
      <div className="mb-5 grid items-end gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <Field label="Find">
          <Input type="search" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        <Field label="Kind">
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All</option>
            {Object.entries(NOTE_KINDS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        {mine ? (
          <>
            <Field label="Notebook">
              <Select value={notebookId} onChange={(e) => setNotebookId(e.target.value)}>
                <option value="">All</option>
                {notebooks.data?.items.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} ({n.notes})
                  </option>
                ))}
              </Select>
            </Field>
            <Notebooks />
          </>
        ) : null}
      </div>
      <QueryView query={notes}>
        {(data) =>
          data.items.length ? (
            <>
              <ul aria-label={VIEWS[view].name} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4">
                {data.items.map((n) => (
                  <NoteCard key={n.id} note={n} view={view} notebook={n.notebookId ? names.get(n.notebookId) : undefined} />
                ))}
              </ul>
              {data.total > data.pageSize ? (
                <Panel className="mt-5">
                  <Pager {...data} noun={['note', 'notes']} onPage={(p) => setPaging({ key, page: p })} />
                </Panel>
              ) : null}
            </>
          ) : (
            <Panel>
              <EmptyState title={term || kind || notebookId ? 'No notes match.' : VIEWS[view].empty} />
            </Panel>
          )
        }
      </QueryView>
    </>
  );
}

function QuickNote({ notebookId }: { notebookId: string }) {
  const refresh = useRefreshNotes();
  const [text, setText] = useState('');
  const add = useMutation({
    mutationFn: () => {
      const [first = '', ...rest] = text.trim().split('\n');
      // One line is a title; more lines are a title and what follows, unless the first is long.
      const titled = first.length <= 120;
      return api('/notes', { method: 'POST', body: { title: titled ? first : '', text: titled ? rest.join('\n').trim() : text.trim(), notebookId: notebookId || null } });
    },
    onSuccess: async () => {
      setText('');
      await refresh();
      toast('Note saved');
    },
  });
  return (
    <Panel className="mb-5">
      <form
        className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Field label="Quick note" hint="The first line becomes its title.">
          <Textarea required rows={2} maxLength={10_000} className="min-h-0" value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Button type="submit" busy={add.isPending} disabled={!text.trim()} className="sm:mb-6.5">
          Save note
        </Button>
        <FormError error={add.error} />
      </form>
    </Panel>
  );
}

function NoteCard({ note: n, view, notebook }: { note: Schemas['NoteSummaryDto']; view: 'mine' | 'shared' | 'bin'; notebook?: string }) {
  const refresh = useRefreshNotes();
  const title = n.title || 'Without a title';
  const change = useMutation({
    mutationFn: async (what: 'pin' | 'restore') => {
      await (what === 'pin' ? api(`/notes/${n.id}`, { method: 'PATCH', body: { pinned: !n.pinned } }) : api(`/notes/${n.id}/restore`, { method: 'POST' }));
      await refresh();
    },
  });
  return (
    <li className="relative flex min-h-36 min-w-0 flex-col rounded-lg border border-line bg-surface p-4 shadow-card focus-within:border-primary hover:border-primary">
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 font-semibold break-words">
          {view === 'bin' ? (
            title
          ) : (
            <Link href={`/notes/${n.id}`} className="after:absolute after:inset-0 after:rounded-lg">
              {title}
            </Link>
          )}
        </h2>
        {view === 'mine' ? (
          <Button variant="ghost" size="icon" className="relative -mt-1.5 -mr-1.5 size-8" aria-pressed={n.pinned} aria-label={`Keep ${title} on top`} title="Keep on top" disabled={change.isPending} onClick={() => change.mutate('pin')}>
            <Pin aria-hidden className={n.pinned ? 'fill-current text-primary' : 'text-muted'} />
          </Button>
        ) : null}
      </div>
      {n.excerpt ? <p className="mt-1 line-clamp-4 text-sm break-words text-muted">{n.excerpt}</p> : null}
      <FormError error={change.error} />
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-muted">
        {n.kind === 'NOTE' ? null : <Badge tone={n.kind === 'IDEA' ? 'violet' : 'primary'}>{NOTE_KINDS[n.kind]}</Badge>}
        {view === 'shared' && n.owner ? <span>{fullName(n.owner)}</span> : null}
        <span>{sinceThen(n.updatedAt)}</span>
        {notebook ? <span>{notebook}</span> : null}
        {n.sharedWith && view === 'mine' ? (
          <span className="inline-flex items-center gap-1">
            <Users aria-hidden className="size-3.5" /> {plural(n.sharedWith, 'reader')}
          </span>
        ) : null}
        {n.remindAt ? (
          <span className="inline-flex items-center gap-1">
            <Bell aria-hidden className="size-3.5" />
            <span className="sr-only">Reminder </span>
            {formatDateTime(n.remindAt)}
          </span>
        ) : null}
      </div>
      {view === 'bin' ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" aria-label={`Bring back ${title}`} busy={change.isPending} onClick={() => change.mutate('restore')}>
            Bring back
          </Button>
          <ConfirmButton
            variant="ghost"
            trigger="Delete for good"
            label={`Delete for good ${title}`}
            title={`Delete ${title} for good?`}
            description="It cannot be brought back."
            confirm="Delete for good"
            onConfirm={async () => {
              await api(`/notes/${n.id}`, { method: 'DELETE' });
              await refresh();
            }}
          />
        </div>
      ) : null}
    </li>
  );
}

function Notebooks() {
  const refresh = useRefreshNotes();
  const [open, setOpen] = useState(false);
  const notebooks = useNotebooks();
  const remove = useMutation({ mutationFn: (id: string) => api(`/notes/notebooks/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Notebooks
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Notebooks"
        description="Notes stay when their notebook is deleted."
        submit="Save"
        onSubmit={async (v) => {
          const items = notebooks.data?.items ?? [];
          for (const n of items) {
            const name = v[`name-${n.id}`];
            if (name && name !== n.name) await api(`/notes/notebooks/${n.id}`, { method: 'PATCH', body: { name } });
          }
          if (v.name) await api('/notes/notebooks', { method: 'POST', body: { name: v.name } });
          await refresh();
        }}
      >
        {notebooks.data?.items.map((n) => (
          <div key={n.id} className="flex items-end gap-2">
            <Field label={`Name of ${n.name}`} className="flex-1">
              <Input name={`name-${n.id}`} required maxLength={80} defaultValue={n.name} />
            </Field>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete ${n.name}`}
              busy={remove.isPending && remove.variables === n.id}
              onClick={() => remove.mutate(n.id)}
            >
              <X aria-hidden />
            </Button>
          </div>
        ))}
        <FormError error={remove.error} />
        <Field label="New notebook">
          <Input name="name" maxLength={80} placeholder="Clients" />
        </Field>
      </FormDialog>
    </>
  );
}

function Bookmarks() {
  const refresh = useRefreshNotes();
  const bookmarks = useQuery({ queryKey: ['notes', 'bookmarks'], queryFn: () => api<Schemas['BookmarkListDto']>('/notes/bookmarks') });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      await api(`/notes/bookmarks/${id}`, { method: 'DELETE' });
      await refresh();
    },
  });
  return (
    <Panel
      title="Bookmarks"
      icon={BookmarkIcon}
      actions={
        <FormDialog
          trigger="Add a bookmark"
          title="Add a bookmark"
          submit="Add"
          onSubmit={async (v) => {
            const own = `${window.location.origin}/`;
            await api('/notes/bookmarks', { method: 'POST', body: { title: v.title, url: v.url!.startsWith(own) ? v.url!.slice(own.length - 1) : v.url } });
            await refresh();
          }}
        >
          <Field label="Name">
            <Input name="title" required maxLength={200} />
          </Field>
          <Field label="Address" hint="Of a website, or copied from the top of a page of SpotWork.">
            <Input name="url" required maxLength={2000} />
          </Field>
        </FormDialog>
      }
    >
      <FormError error={remove.error} />
      <QueryView query={bookmarks} rows={3}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="Bookmarks" className="divide-y divide-line">
              {items.map((b) => (
                <li key={b.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    {b.url.startsWith('/') ? (
                      <Link href={b.url} className="font-medium text-primary underline-offset-2 hover:underline">
                        {b.title}
                      </Link>
                    ) : (
                      <a href={b.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-2 hover:underline">
                        {b.title} <ExternalLink aria-hidden className="size-3.5" />
                      </a>
                    )}
                    <p className="truncate text-sm text-muted">{b.url.startsWith('/') ? 'In SpotWork' : b.url}</p>
                  </div>
                  <Button variant="ghost" size="sm" aria-label={`Delete ${b.title}`} disabled={remove.isPending} onClick={() => remove.mutate(b.id)}>
                    <X aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={VIEWS.bookmarks.empty} />
          )
        }
      </QueryView>
    </Panel>
  );
}
