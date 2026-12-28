'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Presentation } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { fullName, plural, sinceThen } from '@/shared/lib/format';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, FormError, Input } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button, PageHeader, Panel } from '@/shared/ui/primitives';
import { ViewSwitch } from '@/shared/work/timeline';
import type { BoardsView } from './note-views';

const VIEWS: Record<BoardsView, { name: string; href: string; about: string; empty: string }> = {
  mine: { name: 'Mine', href: '/whiteboards', about: 'Yours alone until you share them.', empty: 'No whiteboards yet.' },
  shared: { name: 'Shared with me', href: '/whiteboards?view=shared', about: 'Of colleagues, your projects and the places where you work.', empty: 'Nobody has shared a whiteboard with you.' },
  bin: { name: 'Bin', href: '/whiteboards?view=bin', about: 'Those you deleted. Delete one here and it is gone for good.', empty: 'The bin is empty.' },
};

export const useRefreshBoards = () => {
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: ['whiteboards'] });
};

export function Whiteboards({ view }: { view: BoardsView }) {
  const [search, setSearch] = useState('');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const term = useDeferredValue(search.trim());
  const key = `${view}|${term}`;
  const page = paging.key === key ? paging.page : 1;
  const boards = useQuery({
    queryKey: ['whiteboards', 'list', { view, term, page }],
    queryFn: () => api<Schemas['WhiteboardPageDto']>('/whiteboards', { query: { view, search: term, page, pageSize: 24 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Whiteboards" description={VIEWS[view].about} actions={<><ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} /><NewWhiteboard /></>} />
      <Field label="Find" className="mb-5 sm:max-w-sm">
        <Input type="search" maxLength={100} placeholder="Title" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Field>
      <QueryView query={boards}>
        {(data) =>
          data.items.length ? (
            <>
              <ul aria-label="Whiteboards" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4">
                {data.items.map((b) => (
                  <BoardCard key={b.id} board={b} inBin={view === 'bin'} />
                ))}
              </ul>
              {data.total > data.pageSize ? (
                <Panel className="mt-5">
                  <Pager {...data} noun={['whiteboard', 'whiteboards']} onPage={(p) => setPaging({ key, page: p })} />
                </Panel>
              ) : null}
            </>
          ) : (
            <Panel>
              <EmptyState title={term ? 'No whiteboard matches.' : VIEWS[view].empty} />
            </Panel>
          )
        }
      </QueryView>
    </>
  );
}

function BoardCard({ board: b, inBin }: { board: Schemas['WhiteboardSummaryDto']; inBin: boolean }) {
  const refresh = useRefreshBoards();
  const restore = useMutation({ mutationFn: () => api(`/whiteboards/${b.id}/restore`, { method: 'POST' }), onSuccess: refresh });
  return (
    <li className={cn('relative min-w-0 rounded-lg border border-line bg-surface p-4 shadow-card', !inBin && 'focus-within:border-primary hover:border-primary')}>
      <Presentation aria-hidden className="mb-3 size-6 text-muted" />
      <h2 className="font-semibold break-words">
        {inBin ? (
          b.title
        ) : (
          <Link href={`/whiteboards/${b.id}`} className="after:absolute after:inset-0 after:rounded-lg">
            {b.title}
          </Link>
        )}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {[b.owner ? fullName(b.owner) : 'Owner has left', b.placeName ? `open to ${b.placeName}` : '', b.sharedWith ? `shared with ${plural(b.sharedWith, 'person', 'people')}` : ''].filter(Boolean).join(', ')}
      </p>
      <p className="mt-0.5 text-sm text-muted">Changed {sinceThen(b.updatedAt)}</p>
      <FormError error={restore.error} />
      {inBin ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" aria-label={`Bring back ${b.title}`} busy={restore.isPending} onClick={() => restore.mutate()}>
            Bring back
          </Button>
          <ConfirmButton
            variant="ghost"
            trigger="Delete for good"
            label={`Delete for good ${b.title}`}
            title={`Delete ${b.title} for good?`}
            description="Everything on it is deleted and cannot be brought back."
            confirm="Delete for good"
            onConfirm={async () => {
              await api(`/whiteboards/${b.id}`, { method: 'DELETE' });
              await refresh();
            }}
          />
        </div>
      ) : null}
    </li>
  );
}

export function NewWhiteboard({ project, open, onOpenChange }: { project?: { id: string; name: string }; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const router = useRouter();
  const refresh = useRefreshBoards();
  const templates = useQuery({ queryKey: ['whiteboards', 'templates'], queryFn: () => api<Schemas['BoardTemplateListDto']>('/whiteboards/templates'), staleTime: Infinity });
  const choices = [{ key: '', name: 'Empty board', about: 'Begin with nothing' }, ...(templates.data?.items ?? [])];
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={<><Plus aria-hidden /> New whiteboard</>}
      variant={project ? 'secondary' : 'primary'}
      title="New whiteboard"
      description={project ? `The people of ${project.name} can open it.` : 'Only you can open it until you share it.'}
      submit="Create"
      onSubmit={async (v) => {
        const board = await api<Schemas['WhiteboardDto']>('/whiteboards', { method: 'POST', body: { title: v.title, template: v.template || undefined, projectId: project?.id } });
        await refresh();
        router.push(`/whiteboards/${board.id}`);
      }}
    >
      <Field label="Title">
        <Input name="title" required maxLength={160} />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Start from</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {choices.map((c) => (
            <label key={c.key} className="flex cursor-pointer items-start gap-3 rounded-md border border-line px-3 py-2.5 hover:bg-sunken has-checked:border-primary has-checked:bg-primary-soft">
              <input type="radio" name="template" value={c.key} defaultChecked={!c.key} className="mt-1 size-4 shrink-0 accent-primary" />
              <span className="min-w-0">
                <span className="block font-medium">{c.name}</span>
                <span className="block text-sm text-muted dark:text-ink">{c.about}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </FormDialog>
  );
}

/** Of one project, on its own page. */
export function ProjectBoards({ project }: { project: Schemas['ProjectDto'] }) {
  const boards = useQuery({ queryKey: ['whiteboards', 'list', { projectId: project.id }], queryFn: () => listOf(project.id) });
  return (
    <Panel title="Whiteboards" icon={Presentation} actions={project.canContribute && !project.archived ? <NewWhiteboard project={project} /> : null}>
      <QueryView query={boards} rows={2}>
        {(items) =>
          items.length ? (
            <ul aria-label="Whiteboards" className="divide-y divide-line">
              {items.map((b) => (
                <li key={b.id} className="px-5 py-3.5">
                  <Link href={`/whiteboards/${b.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                    {b.title}
                  </Link>
                  <p className="text-sm text-muted">
                    {b.owner ? `${fullName(b.owner)}, changed` : 'Changed'} {sinceThen(b.updatedAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No whiteboards yet." />
          )
        }
      </QueryView>
    </Panel>
  );
}
/** One's own and those of colleagues, the last changed first. */
async function listOf(projectId: string) {
  const [mine, shared] = await Promise.all((['mine', 'shared'] as const).map((view) => api<Schemas['WhiteboardPageDto']>('/whiteboards', { query: { view, projectId, pageSize: 50 } })));
  return [...mine!.items, ...shared!.items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
