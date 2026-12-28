'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { formatDate, formatDateTime, fullName, plural } from '@/shared/lib/format';
import { addFiles, clearUploads, useUploads, useUploadsOf } from '@/shared/lib/uploads';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { DropArea, FileButton, FileList, Uploads } from '@/shared/ui/files';
import { Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Avatar, Badge, Button, buttonStyles, Notice, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { NewPage, PAGE_KINDS, pagePaths, PageTree, useRefreshKnowledge, useSpace } from './knowledge';
import { RichEditor } from './rich-editor';
import { headingsOf, type RichNode, RichText } from './rich-text';
import { type Saving, useSaver } from './saver';

type Page = Schemas['WikiPageDto'];
type Space = Schemas['WikiSpaceDetailDto'];

const keyOf = (id: string, draft: boolean) => ['knowledge', 'page', id, { draft }];

export function KnowledgePage({ id, draft }: { id: string; draft: boolean }) {
  const page = useQuery({
    queryKey: keyOf(id, draft),
    queryFn: () => api<Page>(`/knowledge/pages/${id}`, { query: { draft: draft || undefined } }),
    // Writing always begins from what is stored now.
    gcTime: draft ? 0 : undefined,
  });
  const space = useSpace(page.data?.spaceId);
  const tree = space.data?.tree ?? [];
  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="grid gap-2 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto">
        {space.data ? (
          <>
            <Link href={`/knowledge/spaces/${space.data.id}`} className="px-2 font-semibold underline-offset-2 hover:underline">
              {space.data.name}
            </Link>
            <details className="xl:hidden">
              <summary className="px-2 py-1 text-sm text-primary">{plural(tree.length, 'page')} here</summary>
              <PageTree tree={tree} current={id} label="Pages of this space" />
            </details>
            <div className="max-xl:hidden">
              <PageTree tree={tree} current={id} label="Pages here" />
            </div>
          </>
        ) : null}
      </aside>
      <div className="min-w-0">
        <QueryView query={page} rows={8}>
          {(p) => (draft && p.canWrite ? <Writing key={p.id} page={p} space={space.data} /> : <Reading page={p} space={space.data} />)}
        </QueryView>
      </div>
    </div>
  );
}

const Crumbs = ({ page: p }: { page: Page }) => (
  <nav aria-label="Above this page" className="mb-2 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
    <Link href="/knowledge" className="text-primary underline underline-offset-2">
      Knowledge base
    </Link>
    {p.above.map((a) => (
      <span key={a.id} className="flex items-center gap-1.5">
        <span aria-hidden>›</span>
        <Link href={`/knowledge/${a.id}`} className="text-primary underline underline-offset-2">
          {a.title}
        </Link>
      </span>
    ))}
  </nav>
);

// ---- reading

function Reading({ page: p, space }: { page: Page; space?: Space }) {
  const doc = p.content as RichNode;
  const headings = headingsOf(doc);
  return (
    <>
      <Crumbs page={p} />
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight break-words">{p.title}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {p.kind === 'PAGE' ? null : <Badge>{PAGE_KINDS[p.kind]}</Badge>}
            {p.publishedAt ? `Published ${formatDate(p.publishedAt)}${p.publishedBy ? ` by ${fullName(p.publishedBy)}` : ''}` : 'Not published yet. Only writers see it.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {p.publishedAt ? <History page={p} /> : null}
          {p.canWrite ? (
            <Link href={`/knowledge/${p.id}?draft=true`} className={buttonStyles()}>
              <Pencil aria-hidden /> Edit
            </Link>
          ) : null}
        </div>
      </header>
      {p.archived ? (
        <div className="mb-5">
          <Notice tone="warn">This page was put aside. Readers cannot open it. It can be brought back from its space.</Notice>
        </div>
      ) : p.publishedAt && p.hasChanges ? (
        <div className="mb-5">
          <Notice>{p.state === 'IN_REVIEW' ? 'A newer version waits to be checked.' : 'A newer version is being written.'} This is what readers see.</Notice>
        </div>
      ) : null}
      <div className={cn('grid grid-cols-1 items-start gap-5', headings.length > 2 && 'min-[90rem]:grid-cols-[minmax(0,1fr)_13rem]')}>
        <Panel className="px-5 py-6 sm:px-8">
          <article aria-label={p.title} className="max-w-3xl text-[15px] leading-relaxed">
            <RichText doc={doc} />
          </article>
        </Panel>
        {headings.length > 2 ? (
          <nav aria-label="On this page" className="sticky top-20 text-sm max-[90rem]:hidden">
            <p className="mb-1.5 font-semibold">On this page</p>
            <ul className="border-l border-line">
              {headings.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className={cn('block py-1 pr-1 text-muted hover:text-ink', h.level > 2 ? 'pl-6' : 'pl-3')}>
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>
      <div className="mt-5 grid gap-5">
        {p.files.length ? (
          <Panel title="Files">
            <FileList label="Files" files={p.files} />
          </Panel>
        ) : null}
        {space ? <Beneath page={p} space={space} /> : null}
        {p.publishedAt && !p.archived ? <PageComments id={p.id} /> : null}
      </div>
    </>
  );
}

function Beneath({ page: p, space }: { page: Page; space: Space }) {
  const below = space.tree.filter((t) => t.parentId === p.id);
  if (!below.length) return null;
  return (
    <Panel title="Pages beneath this one">
      <ul className="divide-y divide-line">
        {below.map((b) => (
          <li key={b.id}>
            <Link href={`/knowledge/${b.id}${b.published ? '' : '?draft=true'}`} className="block px-5 py-3 font-medium hover:bg-sunken">
              {b.title}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function PageComments({ id }: { id: string }) {
  const [shown, setShown] = useState(20);
  const [body, setBody] = useState('');
  const comments = useQuery({ queryKey: ['knowledge', 'comments', id, shown], queryFn: () => api<Schemas['WikiCommentPageDto']>(`/knowledge/pages/${id}/comments`, { query: { pageSize: shown } }) });
  const queries = useQueryClient();
  const again = () => queries.invalidateQueries({ queryKey: ['knowledge', 'comments', id] });
  const add = useMutation({
    mutationFn: () => api(`/knowledge/pages/${id}/comments`, { method: 'POST', body: { body } }),
    onSuccess: async () => {
      setBody('');
      await again();
    },
  });
  return (
    <Panel title="Comments">
      <QueryView query={comments} rows={1}>
        {(data) =>
          data.items.length ? (
            <>
              <ul aria-label="Comments" className="divide-y divide-line">
                {data.items.map((c) => (
                  <li key={c.id} className="flex gap-3 px-5 py-4">
                    {c.author ? <Avatar person={c.author} /> : null}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <span className="font-semibold">{c.author ? fullName(c.author) : 'Former colleague'}</span> <span className="text-muted">{formatDateTime(c.createdAt)}</span>
                      </p>
                      <p className="mt-1 break-words whitespace-pre-wrap">{c.body}</p>
                    </div>
                    {c.canDelete ? (
                      <ConfirmButton
                        variant="ghost"
                        trigger="Delete"
                        label={`Delete comment by ${c.author ? fullName(c.author) : 'a former colleague'}`}
                        title="Delete this comment?"
                        description="It is removed for everyone."
                        confirm="Delete comment"
                        onConfirm={async () => {
                          await api(`/knowledge/pages/${id}/comments/${c.id}`, { method: 'DELETE' });
                          await again();
                        }}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
              {data.total > data.items.length && shown < 100 ? (
                <div className="border-t border-line p-4">
                  <Button size="sm" variant="secondary" onClick={() => setShown(100)}>
                    Show older comments
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <EmptyState title="No comments yet." />
          )
        }
      </QueryView>
      <form
        className="grid justify-items-end gap-3 border-t border-line p-5"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Field label="Add a comment" hint="Everyone who can read this page sees it." className="w-full">
          <Textarea required maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <FormError error={add.error} />
        <Button type="submit" busy={add.isPending}>
          Comment
        </Button>
      </form>
    </Panel>
  );
}

function History({ page: p }: { page: Page }) {
  const router = useRouter();
  const refresh = useRefreshKnowledge();
  const [number, setNumber] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const versions = useQuery({ queryKey: ['knowledge', 'versions', p.id], queryFn: () => api<Schemas['WikiVersionListDto']>(`/knowledge/pages/${p.id}/versions`), enabled: open });
  const chosen = number ?? versions.data?.items[0]?.number ?? null;
  const version = useQuery({ queryKey: ['knowledge', 'version', p.id, chosen], queryFn: () => api<Schemas['WikiVersionDetailDto']>(`/knowledge/pages/${p.id}/versions/${chosen}`), enabled: open && chosen !== null });
  const latest = versions.data?.items[0]?.number;
  const old = p.canWrite && chosen !== null && chosen !== latest;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        History
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Published versions"
        description={old ? 'Bringing one back puts it in the draft. Readers see it once you publish it.' : 'Every version that readers have seen.'}
        submit={old ? 'Bring it back as a draft' : 'Close'}
        onSubmit={async () => {
          if (!old) return;
          await api(`/knowledge/pages/${p.id}/versions/${chosen}/restore`, { method: 'POST' });
          await refresh();
          router.push(`/knowledge/${p.id}?draft=true`);
        }}
      >
        <QueryView query={versions} rows={3}>
          {({ items }) => (
            <Field label="Version">
              <Select value={chosen ?? ''} onChange={(e) => setNumber(Number(e.target.value))}>
                {items.map((v) => (
                  <option key={v.number} value={v.number}>
                    {v.number}, {formatDateTime(v.publishedAt)}
                    {v.publishedBy ? `, ${fullName(v.publishedBy)}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </QueryView>
        {version.data ? (
          <section aria-label={`Version ${version.data.number}`} tabIndex={0} className="max-h-[45dvh] overflow-y-auto rounded-md border border-line p-4">
            {version.data.note ? <p className="mb-3 text-sm text-muted">{version.data.note}</p> : null}
            <p className="mb-3 text-lg font-bold">{version.data.title}</p>
            <RichText doc={version.data.content as RichNode} />
          </section>
        ) : null}
      </FormDialog>
    </>
  );
}

// ---- writing

type Draft = Pick<Schemas['SaveWikiPageDto'], 'title' | 'kind' | 'content'>;

export function SavingNote({ state, onRetry }: { state: Saving['state']; onRetry: () => void }) {
  if (state === 'conflict') return null;
  return (
    <span className="flex items-center gap-2 text-sm text-muted">
      <span role="status">{state === 'failed' ? <span className="font-medium text-bad">Not saved</span> : state === 'saved' ? 'Saved' : 'Saving'}</span>
      {state === 'failed' ? (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </span>
  );
}

/** When someone else was first. What was written stays on the screen until its writer decides. */
export function ConflictNote({ onLoad }: { onLoad: () => void }) {
  return (
    <div className="mb-4">
      <Notice tone="warn" role="alert">
        <p className="mb-2">Someone else changed this while you were writing, so your last changes are not stored. Copy what you want to keep, then load the newer text.</p>
        <Button size="sm" variant="secondary" onClick={onLoad}>
          Load the newer text
        </Button>
      </Notice>
    </div>
  );
}

function Writing({ page, space }: { page: Page; space?: Space }) {
  const queries = useQueryClient();
  const [round, setRound] = useState(0);
  return (
    <Writer
      key={round}
      page={page}
      space={space}
      reload={async () => {
        await queries.refetchQueries({ queryKey: keyOf(page.id, true) });
        setRound(round + 1);
      }}
    />
  );
}

function Writer({ page: p, space, reload }: { page: Page; space?: Space; reload: () => Promise<void> }) {
  const queries = useQueryClient();
  const refresh = useRefreshKnowledge();
  const router = useRouter();
  const [title, setTitle] = useState(p.title);
  const [kind, setKind] = useState(p.kind);
  const [start] = useState(p.content as RichNode);
  const saver = useSaver<Draft>(p.version, async (version, changes) => {
    const stored = await api<Page>(`/knowledge/pages/${p.id}`, { method: 'PATCH', body: { version, ...changes, ...(changes.title === undefined ? {} : { title: changes.title.trim() || 'Without a title' }) } });
    queries.setQueryData(keyOf(p.id, true), stored);
    void queries.invalidateQueries({ queryKey: ['knowledge', 'space'] });
    return stored;
  });
  /** Everything written is stored before anything else happens to the page. */
  const after = async (path: string, body?: object) => {
    if (!(await saver.flush())) throw new Error('Your last changes could not be stored. Try again.');
    await api(`/knowledge/pages/${p.id}/${path}`, { method: 'POST', body: path === 'publish' ? { version: saver.status.getState().version, ...body } : body });
    await refresh();
    if (path !== 'publish') await reload();
  };
  const newer = saver.state === 'saved' && p.version > saver.version;
  const conflict = saver.state === 'conflict' || newer;
  const changed = p.hasChanges || saver.state !== 'saved';
  return (
    <>
      <Crumbs page={p} />
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Badge tone={p.state === 'IN_REVIEW' ? 'warn' : p.publishedAt && !changed ? 'good' : 'neutral'}>{p.state === 'IN_REVIEW' ? 'Waiting to be checked' : p.publishedAt ? (changed ? 'Changed since it was published' : 'Published') : 'Draft'}</Badge>
          {conflict ? null : <SavingNote state={saver.state} onRetry={() => void saver.flush()} />}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/knowledge/${p.id}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
            <Eye aria-hidden /> {p.publishedAt ? 'What readers see' : 'Preview'}
          </Link>
          <MovePage page={p} space={space} />
          <ConfirmButton
            trigger="Put aside"
            title={`Put ${p.title} aside?`}
            description="Readers can no longer open it, nor the pages beneath it. Writers can bring them back."
            confirm="Put aside"
            onConfirm={async () => {
              await api(`/knowledge/pages/${p.id}`, { method: 'DELETE' });
              await refresh();
              router.push(`/knowledge/spaces/${p.spaceId}`);
            }}
          />
          {p.state === 'IN_REVIEW' && p.canPublish ? (
            <FormDialog trigger="Send back" title="Send this page back" description="Its writer reads your words." submit="Send back" onSubmit={(v) => after('decline', { note: v.note })}>
              <Field label="What should change?">
                <Textarea name="note" required minLength={2} maxLength={1000} />
              </Field>
            </FormDialog>
          ) : null}
          {p.canPublish ? (
            <FormDialog
              trigger="Publish"
              variant="primary"
              title={`Publish ${title || 'this page'}?`}
              description={`Everyone who can read ${p.spaceName} sees it from now on.`}
              submit="Publish"
              onSubmit={async (v) => {
                await after('publish', { note: v.note });
                toast('Page published');
                router.push(`/knowledge/${p.id}`);
              }}
            >
              <Field label="What changed?" hint="Optional. Kept in the history.">
                <Input name="note" maxLength={300} />
              </Field>
            </FormDialog>
          ) : p.state === 'IN_REVIEW' ? null : (
            <ConfirmButton
              trigger="Send in to be checked"
              title="Send this page in?"
              description="Whoever looks after this space is told. They publish it, or send it back with what should change."
              confirm="Send in"
              tone="primary"
              onConfirm={async () => {
                await after('submit');
                toast('Page sent in');
              }}
            />
          )}
        </div>
      </header>
      {p.reviewNote && p.state === 'DRAFT' ? (
        <div className="mb-4">
          <Notice tone="warn">
            <p className="font-semibold">It was sent back:</p>
            <p className="break-words whitespace-pre-wrap">{p.reviewNote}</p>
          </Notice>
        </div>
      ) : null}
      {conflict ? <ConflictNote onLoad={() => void reload()} /> : null}
      <div className="mb-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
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
        <Field label="Kind">
          <Select
            value={kind}
            onChange={(e) => {
              const next = e.target.value as Schemas['WikiKind'];
              setKind(next);
              saver.change({ kind: next });
            }}
          >
            {Object.entries(PAGE_KINDS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <RichEditor label="Text of the page" content={start} onChange={(content) => saver.change({ content })} pictures={p.files.filter((f) => f.mime.startsWith('image/')).map(({ id, name }) => ({ id, name }))} />
      <div className="mt-5 grid gap-5">
        <PageFiles page={p} />
        {space ? (
          <div>
            <NewPage space={space} parentId={p.id} trigger="Add a page beneath this one" />
          </div>
        ) : null}
      </div>
    </>
  );
}

function MovePage({ page: p, space }: { page: Page; space?: Space }) {
  const refresh = useRefreshKnowledge();
  const own = space?.tree.find((t) => t.id === p.id);
  const [parentId, setParentId] = useState<string | null>(null);
  if (!space || !own) return null;
  const under = parentId ?? own.parentId ?? '';
  const beneath = new Set([p.id]);
  // The tree comes with each page after its parent.
  for (const t of space.tree) if (t.parentId && beneath.has(t.parentId)) beneath.add(t.id);
  const siblings = space.tree.filter((t) => (t.parentId ?? '') === under && t.id !== p.id);
  const all = space.tree.filter((t) => (t.parentId ?? '') === (own.parentId ?? ''));
  const next = under === (own.parentId ?? '') ? all[all.findIndex((t) => t.id === p.id) + 1]?.id : undefined;
  return (
    <FormDialog
      trigger="Move"
      title="Move this page"
      description="The pages beneath it come along."
      submit="Move"
      onSubmit={async (v) => {
        await api(`/knowledge/pages/${p.id}/move`, { method: 'POST', body: { parentId: under || null, beforeId: v.beforeId || null } });
        await refresh();
        setParentId(null);
      }}
    >
      <Field label="Beneath">
        <Select value={under} onChange={(e) => setParentId(e.target.value)}>
          <option value="">Nothing, at the top</option>
          {pagePaths(space.tree)
            .filter((t) => !beneath.has(t.id))
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.path}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Before">
        <Select name="beforeId" key={under} defaultValue={next ?? ''}>
          {siblings.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
          <option value="">Nothing, at the end</option>
        </Select>
      </Field>
    </FormDialog>
  );
}

/** Files of a page. Readers get them once it is published. */
function PageFiles({ page: p }: { page: Page }) {
  const queries = useQueryClient();
  const name = `page:${p.id}`;
  const { ready, busy } = useUploadsOf(name);
  // Only the files are taken over: the words belong to the writer.
  const again = async () => {
    const fresh = await api<Page>(`/knowledge/pages/${p.id}`, { query: { draft: true } });
    queries.setQueryData<Page>(keyOf(p.id, true), (old) => old && { ...old, files: fresh.files });
  };
  const add = useMutation({
    mutationFn: async () => {
      const files = (useUploads.getState()[name] ?? []).flatMap((u) => u.done ?? []);
      if (!files.length) return;
      await api(`/knowledge/pages/${p.id}/files`, { method: 'POST', body: { fileIds: files.map((f) => f.id) } });
      clearUploads(name, files);
      await again();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/knowledge/pages/${p.id}/files/${id}`, { method: 'DELETE' }), onSuccess: again });
  const take = (files: File[]) => void addFiles(name, files, { most: 10 }).then(() => add.mutate());
  return (
    <DropArea onFiles={take}>
      <Panel title="Files" actions={<FileButton label="Add files" disabled={busy} onFiles={take} />}>
        <FormError error={remove.error ?? add.error} />
        {p.files.length ? <FileList label="Files" files={p.files} onRemove={(f) => remove.mutate(f.id)} removing={remove.isPending} /> : <EmptyState title="No files yet.">Pictures added here can be shown within the text.</EmptyState>}
        <Uploads name={name} className="border-t border-line p-5" />
        {ready.length && add.isError ? (
          <div className="px-5 pb-5">
            <Button size="sm" variant="secondary" busy={add.isPending} onClick={() => add.mutate()}>
              Try to add them again
            </Button>
          </div>
        ) : null}
      </Panel>
    </DropArea>
  );
}
