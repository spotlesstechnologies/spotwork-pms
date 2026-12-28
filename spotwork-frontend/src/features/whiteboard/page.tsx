'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand';
import { api, ApiError, type Schemas } from '@/shared/lib/api';
import { fullName, sinceThen } from '@/shared/lib/format';
import { fileName, saveFile } from '@/shared/lib/save-file';
import { useMe } from '@/shared/lib/session';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Button, Notice, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { joinBoard, leaveBoard, onBoard, sayPointer, useLive } from '@/shared/chat/live';
import { chosenShares, ShareFields } from '../sharing';
import { useRefreshBoards } from '../whiteboards';
import { Canvas, type Guest, ThingList } from './canvas';
import { around, boxOf, describe, type Items, PAPER } from './geometry';
import { createBoard, type Changes } from './sync';

type BoardInfo = Schemas['WhiteboardDto'];
const keyOf = (id: string) => ['whiteboards', 'one', id];

export function WhiteboardPage({ id }: { id: string }) {
  const queries = useQueryClient();
  const [round, setRound] = useState(0);
  // Always from what is stored now; from then on the board keeps itself up to date.
  const board = useQuery({ queryKey: keyOf(id), queryFn: () => api<BoardInfo>(`/whiteboards/${id}`), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  return (
    <>
      <Link href="/whiteboards" className="mb-3 inline-block text-sm font-medium text-primary underline">
        Whiteboards
      </Link>
      <QueryView query={board} rows={8}>
        {(b) => (
          <OpenBoard
            key={round}
            info={b}
            reload={async () => {
              await queries.resetQueries({ queryKey: keyOf(id) });
              setRound((r) => r + 1);
            }}
          />
        )}
      </QueryView>
    </>
  );
}

function OpenBoard({ info: b, reload }: { info: BoardInfo; reload: () => Promise<void> }) {
  const queries = useQueryClient();
  const refresh = useRefreshBoards();
  const router = useRouter();
  const [board] = useState(() =>
    createBoard(b, {
      pull: (since) => api<Changes>(`/whiteboards/${b.id}/changes`, { query: { since } }),
      push: (since, changes) => api<Changes>(`/whiteboards/${b.id}/changes`, { method: 'POST', body: { since, changes } }),
    }),
  );
  const { state } = useStore(board.store);
  const [selected, setSelected] = useState<string[]>([]);
  const guests = useGuests(b, board);
  const comments = useQuery({ queryKey: ['whiteboards', 'comments', b.id], queryFn: () => api<Schemas['WhiteboardCommentListDto']>(`/whiteboards/${b.id}/comments`), enabled: !b.inBin });
  const marks = useMemo(() => {
    const count: Record<string, number> = {};
    for (const c of comments.data?.items ?? []) if (c.itemId && !c.resolved) count[c.itemId] = (count[c.itemId] ?? 0) + 1;
    return count;
  }, [comments.data]);

  useEffect(() => {
    const stay = (e: BeforeUnloadEvent) => {
      if (!board.unsent()) return;
      void board.flush();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', stay);
    return () => {
      window.removeEventListener('beforeunload', stay);
      void board.flush().finally(() => board.stop());
    };
  }, [board]);

  const canEdit = b.canEdit && state !== 'closed' && state !== 'refused';
  return (
    <>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight break-words">{b.title}</h1>
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
            <span role="status">{state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving' : 'Not saved'}</span>
            {b.isOwner ? null : <span>{b.owner ? `By ${fullName(b.owner)}` : 'Its owner has left'}</span>}
            {b.placeName ? <span>Open to {b.placeName}</span> : null}
            {b.canEdit ? null : <Badge>Only to look at</Badge>}
            {guests.length ? <span>Here now: {guests.map((g) => g.name).join(', ')}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TakeAlong title={b.title} items={() => board.store.getState().items} />
          <ConfirmButton
            trigger="Make a copy"
            title="Copy this whiteboard?"
            description="The copy is yours alone until you share it. Comments are not copied."
            confirm="Copy"
            tone="primary"
            onConfirm={async () => {
              if (!(await board.flush())) throw new Error('Your last changes are not stored yet. Try again.');
              const copy = await api<BoardInfo>(`/whiteboards/${b.id}/copy`, { method: 'POST' });
              await refresh();
              router.push(`/whiteboards/${copy.id}`);
            }}
          />
          {b.canEdit ? (
            <FormDialog
              trigger="Rename"
              title="Rename the whiteboard"
              submit="Save"
              onSubmit={async (v) => {
                const next = await api<BoardInfo>(`/whiteboards/${b.id}`, { method: 'PATCH', body: { title: v.title } });
                queries.setQueryData<BoardInfo>(keyOf(b.id), (old) => old && { ...old, title: next.title });
              }}
            >
              <Field label="Title">
                <Input name="title" required maxLength={160} defaultValue={b.title} />
              </Field>
            </FormDialog>
          ) : null}
          {b.isOwner && !b.inBin ? (
            <>
              <ShareBoard board={b} />
              <ConfirmButton
                trigger="Delete"
                title={`Delete ${b.title}?`}
                description="It goes to the bin, where you can bring it back. Nobody else can open it from there."
                confirm="Delete"
                onConfirm={async () => {
                  await api(`/whiteboards/${b.id}`, { method: 'DELETE' });
                  router.push('/whiteboards');
                  await refresh();
                }}
              />
            </>
          ) : null}
        </div>
      </header>
      {b.inBin ? (
        <div className="mb-3">
          <Notice tone="warn">This whiteboard is in the bin. Bring it back to change it.</Notice>
        </div>
      ) : null}
      {state === 'closed' ? (
        <div className="mb-3">
          <Notice tone="warn" role="alert">
            <p className="mb-2">You can no longer change this whiteboard, or it was deleted. What you see may be out of date.</p>
            <Button size="sm" variant="secondary" onClick={() => void reload()}>
              Look again
            </Button>
          </Notice>
        </div>
      ) : state === 'refused' ? (
        <div className="mb-3">
          <Notice tone="bad" role="alert">
            <p className="mb-2">Your last change could not be stored. The board may be full. Load it again to go on; that change is lost.</p>
            <Button size="sm" variant="secondary" onClick={() => void reload()}>
              Load again
            </Button>
          </Notice>
        </div>
      ) : state === 'failed' ? (
        <div className="mb-3">
          <Notice tone="warn" role="alert">
            SpotWork cannot be reached. Your changes are kept here and sent as soon as it can. Do not close this page.
          </Notice>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <Canvas
          board={board}
          canEdit={canEdit}
          title={b.title}
          guests={guests}
          onPointer={(p) => sayPointer(b.id, p.x, p.y)}
          selected={selected}
          setSelected={setSelected}
          marks={marks}
          className="h-[calc(100dvh-13.5rem)] min-h-96"
        />
        <div className="grid content-start gap-4 xl:max-h-[calc(100dvh-13.5rem)] xl:overflow-y-auto">
          {b.inBin ? null : <BoardComments id={b.id} comments={comments} selected={selected} setSelected={setSelected} canEdit={b.canEdit} items={board.store} />}
          <Panel title="On the board">
            <ThingList board={board} selected={selected} setSelected={setSelected} />
          </Panel>
        </div>
      </div>
    </>
  );
}

const GONE_AFTER = 10_000;
/** Follows the board as others change it, and where they point. */
function useGuests(b: BoardInfo, board: ReturnType<typeof createBoard>): Guest[] {
  const queries = useQueryClient();
  const connection = useLive((s) => s.connection);
  const [seen, setSeen] = useState<Record<string, { x: number; y: number; at: number }>>({});
  const people = useQuery({ queryKey: ['employees', 'picker', { organisationId: undefined }], queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { pageSize: 100 } }) });
  useEffect(() => {
    if (!connection || b.inBin) return;
    let over = false;
    const join = () =>
      joinBoard(b.id, connection)
        // Whatever happened before this moment was not heard of.
        .then(() => (over ? undefined : board.behind()))
        .catch((e: unknown) => {
          // Closed to this person: asking for changes tells the board so.
          if (!over && e instanceof ApiError && e.status !== 0) board.behind();
        });
    void join();
    const stop = onBoard(b.id, (event) => {
      if (event.type === 'whiteboard') {
        board.behind(event.seq);
        void queries.invalidateQueries({ queryKey: ['whiteboards', 'comments', b.id] });
      } else if (event.type === 'whiteboardClosed') void join();
      else setSeen((s) => ({ ...s, [event.userId]: { x: event.x, y: event.y, at: Date.now() } }));
    });
    const sweep = setInterval(() => setSeen((s) => (Object.values(s).some((p) => Date.now() - p.at > GONE_AFTER) ? Object.fromEntries(Object.entries(s).filter(([, p]) => Date.now() - p.at <= GONE_AFTER)) : s)), 2000);
    return () => {
      over = true;
      stop();
      clearInterval(sweep);
      leaveBoard(b.id);
    };
  }, [b.id, b.inBin, board, connection, queries]);
  return useMemo(() => {
    const names = new Map([...(people.data?.items ?? []), ...b.shares.map((s) => s.person), ...(b.owner ? [b.owner] : [])].map((p) => [p.id, fullName(p)]));
    return Object.entries(seen).map(([id, p]) => ({ id, name: names.get(id) ?? 'A colleague', x: p.x, y: p.y }));
  }, [seen, people.data, b.shares, b.owner]);
}

function ShareBoard({ board: b }: { board: BoardInfo }) {
  const me = useMe();
  const queries = useQueryClient();
  const projects = useQuery({ queryKey: ['projects', 'choice'], queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { state: 'OPEN', pageSize: 100 } }) });
  const now = b.projectId ? `project:${b.projectId}` : b.organisationId ? `place:${b.organisationId}:${b.departmentId ?? ''}` : '';
  const places = new Map<string, string>();
  for (const m of me.memberships) {
    places.set(`place:${m.organisation.id}:`, `Everyone at ${m.organisation.name}`);
    if (m.department) places.set(`place:${m.organisation.id}:${m.department.id}`, `${m.department.name}, ${m.organisation.name}`);
  }
  for (const p of projects.data?.items ?? []) places.set(`project:${p.id}`, `Project ${p.name}`);
  if (now && !places.has(now)) places.set(now, b.placeName ?? 'As it is now');
  const [place, setPlace] = useState(now);
  return (
    <FormDialog
      trigger={<><Users aria-hidden /> Share</>}
      title="Who can open this whiteboard?"
      submit="Save"
      onSubmit={async (v, data) => {
        const [kind, first, second] = place.split(':');
        await api(`/whiteboards/${b.id}/shares`, { method: 'POST', body: { people: chosenShares(data) } });
        const next = await api<BoardInfo>(`/whiteboards/${b.id}`, {
          method: 'PATCH',
          body: {
            openToChange: place ? v.openToChange === 'on' : b.openToChange,
            ...(place === now ? {} : { projectId: kind === 'project' ? first : null, organisationId: kind === 'place' ? first : null, departmentId: kind === 'place' ? second || null : null }),
          },
        });
        // What is on it stays as it is here.
        queries.setQueryData(keyOf(b.id), next);
        toast('Sharing saved');
      }}
    >
      <ShareFields shares={b.shares} />
      <Field label="Also open to">
        <Select value={place} onChange={(e) => setPlace(e.target.value)}>
          <option value="">Nobody else</option>
          {[...places].map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      {place ? <Checkbox name="openToChange" label="They can change it too" defaultChecked={b.openToChange} /> : null}
    </FormDialog>
  );
}

function BoardComments({ id, comments, selected, setSelected, canEdit, items }: {
  id: string;
  comments: ReturnType<typeof useQuery<Schemas['WhiteboardCommentListDto']>>;
  selected: string[];
  setSelected: (ids: string[]) => void;
  canEdit: boolean;
  items: ReturnType<typeof createBoard>['store'];
}) {
  const me = useMe();
  const queries = useQueryClient();
  const all = useStore(items, (s) => s.items);
  const [body, setBody] = useState('');
  const [settled, setSettled] = useState(false);
  const about = selected.length === 1 && all[selected[0]!] ? selected[0]! : null;
  const keep = (data: Schemas['WhiteboardCommentListDto']) => queries.setQueryData(['whiteboards', 'comments', id], data);
  const add = useMutation({
    mutationFn: () => api<Schemas['WhiteboardCommentListDto']>(`/whiteboards/${id}/comments`, { method: 'POST', body: { body, itemId: about } }),
    onSuccess: (data) => {
      setBody('');
      keep(data);
    },
  });
  const settle = useMutation({ mutationFn: (c: Schemas['WhiteboardCommentDto']) => api<Schemas['WhiteboardCommentListDto']>(`/whiteboards/${id}/comments/${c.id}`, { method: 'PATCH', body: { resolved: !c.resolved } }), onSuccess: keep });
  return (
    <Panel title="Comments">
      <form
        className="grid gap-2.5 border-b border-line p-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Field label="Add a comment" hint={about ? `About ${describe(all[about]!, all)}` : 'About the whole board. Select one thing to comment on it.'}>
          <Textarea required rows={2} maxLength={2000} className="min-h-0" value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <FormError error={add.error ?? settle.error} />
        <Button type="submit" size="sm" busy={add.isPending} className="justify-self-start">
          Comment
        </Button>
      </form>
      <QueryView query={comments} rows={1}>
        {(data) => {
          const shown = data.items.filter((c) => settled || !c.resolved);
          const hidden = data.items.length - data.items.filter((c) => !c.resolved).length;
          return (
            <>
              {shown.length ? (
                <ul aria-label="Comments" className="divide-y divide-line">
                  {shown.map((c) => (
                    <li key={c.id} className="px-4 py-3">
                      <p className="text-sm">
                        <span className="font-semibold">{c.author ? fullName(c.author) : 'Former colleague'}</span> <span className="text-muted">{sinceThen(c.createdAt)}</span>
                      </p>
                      {c.itemId && all[c.itemId] ? (
                        <button type="button" onClick={() => setSelected([c.itemId!])} className="max-w-full truncate text-left text-sm text-primary underline underline-offset-2">
                          {describe(all[c.itemId]!, all)}
                        </button>
                      ) : null}
                      <p className="mt-0.5 break-words whitespace-pre-wrap">{c.body}</p>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {canEdit || c.author?.id === me.id ? (
                          <Button size="sm" variant="secondary" disabled={settle.isPending} onClick={() => settle.mutate(c)}>
                            {c.resolved ? 'Open again' : 'Settled'}
                          </Button>
                        ) : null}
                        {c.canDelete ? (
                          <ConfirmButton
                            variant="ghost"
                            trigger="Delete"
                            label={`Delete comment by ${c.author ? fullName(c.author) : 'a former colleague'}`}
                            title="Delete this comment?"
                            description="It is removed for everyone."
                            confirm="Delete comment"
                            onConfirm={async () => {
                              await api(`/whiteboards/${id}/comments/${c.id}`, { method: 'DELETE' });
                              await queries.invalidateQueries({ queryKey: ['whiteboards', 'comments', id] });
                            }}
                          />
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No open comments." />
              )}
              {hidden ? (
                <div className="border-t border-line px-4 py-2">
                  <Checkbox label={`Show ${hidden} settled`} checked={settled} onChange={(e) => setSettled(e.target.checked)} />
                </div>
              ) : null}
            </>
          );
        }}
      </QueryView>
    </Panel>
  );
}

const WIDEST = 6000;
/** The board as a picture, made from what is on the screen. */
function pictureOf(items: Items): { svg: string; w: number; h: number } {
  const layer = document.querySelector('[data-board]');
  const box = around(Object.values(items).map((i) => boxOf(i, items)));
  if (!layer || !box) throw new Error('There is nothing on the board yet.');
  const [x, y, w, h] = [box.x - 40, box.y - 40, box.w + 80, box.h + 80];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PAPER}"/>${new XMLSerializer().serializeToString(layer)}</svg>`;
  return { svg, w, h };
}

function TakeAlong({ title, items }: { title: string; items: () => Items }) {
  return (
    <FormDialog
      trigger={<><Download aria-hidden /> Export</>}
      title="Export the whiteboard"
      description="Everything on it, as a picture."
      submit="Export"
      onSubmit={async (v) => {
        const { svg, w, h } = pictureOf(items());
        const vector = new Blob([svg], { type: 'image/svg+xml' });
        if (v.format === 'svg') return saveFile(vector, fileName(title, 'svg'));
        const url = URL.createObjectURL(vector);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const scale = Math.min(2, WIDEST / Math.max(w, h));
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(w * scale);
          canvas.height = Math.ceil(h * scale);
          canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
          const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
          if (!png) throw new Error('This browser could not make the picture. Try the other format.');
          saveFile(png, fileName(title, 'png'));
        } finally {
          URL.revokeObjectURL(url);
        }
      }}
    >
      <Field label="Format">
        <Select name="format">
          <option value="png">Picture (.png)</option>
          <option value="svg">Drawing that stays sharp at any size (.svg)</option>
        </Select>
      </Field>
    </FormDialog>
  );
}
