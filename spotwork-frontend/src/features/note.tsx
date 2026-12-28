'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDateTime, fullName, plural, shiftDay } from '@/shared/lib/format';
import { ErrorState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Button, Notice, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { clockThere, dayThere, fromThere } from '@/shared/work/event-time';
import { ConflictNote, SavingNote } from './knowledge-page';
import { NOTE_KINDS, useNotebooks, useRefreshNotes } from './notes';
import { RichEditor } from './rich-editor';
import { openChecks, type RichNode, RichText } from './rich-text';
import { useSaver } from './saver';
import { chosenShares, ShareFields } from './sharing';
import { useRefreshWork } from '@/shared/work/task-form';

type Note = Schemas['NoteDto'];
const keyOf = (id: string) => ['notes', 'one', id];

export function NotePage({ id }: { id: string }) {
  // Writing always begins from what is stored now.
  const note = useQuery({ queryKey: keyOf(id), queryFn: () => api<Note>(`/notes/${id}`), gcTime: 0 });
  const queries = useQueryClient();
  const [round, setRound] = useState(0);
  return (
    <>
      <Link href={note.data?.isOwner === false ? '/notes?view=shared' : '/notes'} className="mb-4 inline-block text-sm font-medium text-primary underline">
        My notes
      </Link>
      <QueryView query={note} rows={8}>
        {(n) =>
          n.canEdit ? (
            <Writer
              key={round}
              note={n}
              reload={async () => {
                await queries.refetchQueries({ queryKey: keyOf(id) });
                setRound(round + 1);
              }}
            />
          ) : (
            <Reader note={n} />
          )
        }
      </QueryView>
    </>
  );
}

function Reader({ note: n }: { note: Note }) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight break-words">{n.title || 'Without a title'}</h1>
      <p className="mt-1 mb-5 text-sm text-muted">
        {n.owner ? `Shared by ${fullName(n.owner)}. ` : ''}Changed {formatDateTime(n.updatedAt)}.
      </p>
      {n.inBin ? (
        <div className="mb-4">
          <Notice tone="warn">This note is in the bin. Bring it back to change it.</Notice>
        </div>
      ) : null}
      <Panel className="px-5 py-6 sm:px-8">
        <div className="max-w-3xl text-[15px] leading-relaxed">
          <RichText doc={n.content as RichNode} />
        </div>
      </Panel>
      {n.isOwner || n.inBin ? null : (
        <div className="mt-5">
          <Leave note={n} />
        </div>
      )}
    </>
  );
}

function Leave({ note: n }: { note: Note }) {
  const router = useRouter();
  const refresh = useRefreshNotes();
  return (
    <ConfirmButton
      trigger={n.isOwner ? 'Delete' : 'Stop reading it'}
      title={n.isOwner ? `Delete ${n.title || 'this note'}?` : 'Take this note off your list?'}
      description={n.isOwner ? 'It goes to the bin, where you can bring it back. Those you shared it with can no longer open it.' : 'Its owner keeps it, and can share it with you again.'}
      confirm={n.isOwner ? 'Delete' : 'Take it off'}
      onConfirm={async () => {
        await api(`/notes/${n.id}`, { method: 'DELETE' });
        router.push(n.isOwner ? '/notes' : '/notes?view=shared');
        await refresh();
      }}
    />
  );
}

function Writer({ note: n, reload }: { note: Note; reload: () => Promise<void> }) {
  const queries = useQueryClient();
  const refresh = useRefreshNotes();
  const [title, setTitle] = useState(n.title);
  const [start] = useState(n.content as RichNode);
  const keep = (stored: Note) => queries.setQueryData(keyOf(n.id), stored);
  const saver = useSaver<{ title: string; content: object }>(n.version, async (version, changes) => {
    const stored = await api<Note>(`/notes/${n.id}`, { method: 'PATCH', body: { version, ...changes } });
    keep(stored);
    void queries.invalidateQueries({ queryKey: ['notes', 'list'] });
    return stored;
  });
  const conflict = saver.state === 'conflict' || (saver.state === 'saved' && n.version > saver.version);
  const set = useMutation({
    mutationFn: async (body: Schemas['SaveNoteDto']) => {
      keep(await api<Note>(`/notes/${n.id}`, { method: 'PATCH', body }));
      void queries.invalidateQueries({ queryKey: ['notes', 'list'] });
    },
  });
  return (
    <>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-h-8 flex-wrap items-center gap-3">
          {conflict ? null : <SavingNote state={saver.state} onRetry={() => void saver.flush()} />}
          {n.isOwner ? null : <Badge>{n.owner ? `Shared by ${fullName(n.owner)}` : 'Shared'}</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MakeTasks note={n} before={saver.flush} />
          {n.isOwner ? (
            <FormDialog
              trigger={<><Users aria-hidden /> {n.shares.length ? `Shared with ${n.shares.length}` : 'Share'}</>}
              title="Share this note"
              description="Only the people you choose can open it."
              submit="Save"
              onSubmit={async (_, data) => {
                keep(await api<Note>(`/notes/${n.id}/shares`, { method: 'POST', body: { people: chosenShares(data) } }));
                await refresh();
              }}
            >
              <ShareFields shares={n.shares} />
            </FormDialog>
          ) : null}
          <Leave note={n} />
        </div>
      </header>
      {conflict ? <ConflictNote onLoad={() => void reload()} /> : null}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid min-w-0 gap-4">
          <Field label="Title">
            <Input
              maxLength={200}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                saver.change({ title: e.target.value });
              }}
            />
          </Field>
          <RichEditor label="Text of the note" content={start} onChange={(content) => saver.change({ content })} />
        </div>
        {n.isOwner ? (
          <Panel title="Details">
            <div className="grid gap-4 p-4">
              <FormError error={set.error} />
              <Details note={n} set={(body) => set.mutate(body)} />
            </div>
          </Panel>
        ) : null}
      </div>
    </>
  );
}

function Details({ note: n, set }: { note: Note; set: (body: Schemas['SaveNoteDto']) => void }) {
  const notebooks = useNotebooks();
  const projects = useQuery({ queryKey: ['projects', 'choice'], queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { state: 'OPEN', pageSize: 100 } }) });
  const today = companyToday();
  const [from, to] = [shiftDay(today, -14), shiftDay(today, 28)];
  const events = useQuery({ queryKey: ['events', 'near', from], queryFn: () => api<Schemas['EventListDto']>('/events', { query: { from, to } }) });
  // Each once, however often it repeats.
  const near = [...new Map((events.data?.items ?? []).filter((e) => e.id !== n.event?.id).map((e) => [e.id, e])).values()];
  return (
    <>
      <Field label="Kind">
        <Select value={n.kind} onChange={(e) => set({ kind: e.target.value as Schemas['NoteKind'] })}>
          {Object.entries(NOTE_KINDS).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Notebook">
        <Select value={n.notebookId ?? ''} onChange={(e) => set({ notebookId: e.target.value || null })}>
          <option value="">None</option>
          {notebooks.data?.items.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Project">
        <Select value={n.project?.id ?? ''} onChange={(e) => set({ projectId: e.target.value || null })}>
          <option value="">None</option>
          {n.project && !projects.data?.items.some((p) => p.id === n.project!.id) ? <option value={n.project.id}>{n.project.name}</option> : null}
          {projects.data?.items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      {n.project ? (
        <Link href={`/projects/${n.project.id}`} className="-mt-2 text-sm text-primary underline">
          Open the project
        </Link>
      ) : null}
      <Field label="Meeting or event">
        <Select value={n.event?.id ?? ''} onChange={(e) => set({ eventId: e.target.value || null })}>
          <option value="">None</option>
          {n.event ? <option value={n.event.id}>{n.event.name}</option> : null}
          {near.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </Select>
      </Field>
      {n.event ? (
        <Link href={`/calendar/${n.event.id}`} className="-mt-2 text-sm text-primary underline">
          Open the event
        </Link>
      ) : null}
      <Reminder key={n.remindAt ?? 'none'} note={n} set={set} />
    </>
  );
}

function Reminder({ note: n, set }: { note: Note; set: (body: Schemas['SaveNoteDto']) => void }) {
  return n.remindAt ? (
    <div className="grid justify-items-start gap-2">
      <p className="text-sm">
        <span className="font-medium">Reminder</span>
        <br />
        {formatDateTime(n.remindAt)}
      </p>
      <ConfirmButton trigger="Remove reminder" title="Remove the reminder?" description="You are not told about this note any more." confirm="Remove" tone="primary" onConfirm={() => set({ remindAt: null })} />
    </div>
  ) : (
    <FormDialog trigger="Set a reminder" title="Set a reminder" description="You are told in SpotWork at that time, by the clock in Lagos." submit="Set reminder" onSubmit={(v) => set({ remindAt: fromThere(v.date!, v.time!) })}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Day">
          <Input type="date" name="date" required min={dayThere(new Date())} defaultValue={shiftDay(companyToday(), 1)} />
        </Field>
        <Field label="Time">
          <Input type="time" name="time" required defaultValue={clockThere('2027-01-01T08:00:00Z')} />
        </Field>
      </div>
    </FormDialog>
  );
}

/** Each chosen line of a checklist becomes a task of a project. */
function MakeTasks({ note: n, before }: { note: Note; before: () => Promise<boolean> }) {
  const refreshWork = useRefreshWork();
  const [open, setOpen] = useState(false);
  const projects = useQuery({ queryKey: ['projects', 'choice'], queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { state: 'OPEN', pageSize: 100 } }), enabled: open });
  const checks = openChecks(n.content as RichNode).filter((c) => c.length >= 2);
  // Without a checklist the note itself is what has to be done.
  const lines = checks.length ? checks : n.title.length >= 2 ? [n.title] : [];
  return (
    <>
    {/* The lines are read from what is stored. */}
    <Button size="sm" variant="secondary" onClick={() => void before().then(() => setOpen(true))}>
      <ListPlus aria-hidden /> Make tasks
    </Button>
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      title="Make tasks"
      description={checks.length ? 'Each line that is not ticked can become a task.' : 'Give the note a checklist to make several tasks at once.'}
      submit="Make tasks"
      onSubmit={async (v, data) => {
        const chosen = data.getAll('line').map((i) => lines[Number(i)]!);
        if (!chosen.length) throw new Error('Choose at least one line.');
        let made = 0;
        try {
          for (const line of chosen) {
            await api(`/projects/${v.projectId}/tasks`, { method: 'POST', body: { title: line.slice(0, 200), ...(line.length > 200 ? { description: line } : {}) } });
            made++;
          }
        } catch (error) {
          throw made ? new Error(`${plural(made, 'task')} made, then this happened: ${error instanceof Error ? error.message : 'something went wrong.'} Choose only the rest and try again.`) : error;
        } finally {
          if (made) await refreshWork();
        }
        toast(`${plural(made, 'task')} made`);
      }}
    >
      {projects.isError ? <ErrorState error={projects.error} /> : null}
      <Field label="Project">
        <Select name="projectId" required key={projects.isSuccess ? 'ready' : 'loading'} defaultValue={n.project?.id ?? ''}>
          <option value="">Choose one</option>
          {projects.data?.items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Lines</legend>
        {lines.length ? lines.map((line, i) => <Checkbox key={`${i}-${line}`} name="line" value={i} defaultChecked label={line} />) : <p className="text-muted">This note has no title and no checklist yet.</p>}
      </fieldset>
    </FormDialog>
    </>
  );
}
