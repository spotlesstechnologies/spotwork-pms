'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ChevronRight, Folder, FolderKanban, Lock, Users } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, formatSize, fullName, plural } from '@/shared/lib/format';
import { addFiles, clearUploads, useUploads, useUploadsOf } from '@/shared/lib/uploads';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { DownloadButton, DropArea, FileButton, FileKind, Uploads } from '@/shared/ui/files';
import { Field, FormError, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ViewSwitch } from '@/shared/work/timeline';

type Kind = Schemas['LibraryPlaceKind'];
type Place = Schemas['LibraryPlaceDto'];
type Doc = Schemas['LibraryDocumentDto'];

export const DOCUMENT_VIEWS = [
  { name: 'All files', href: '/documents' },
  { name: 'Library', href: '/documents?view=library' },
];
const KINDS: Record<Kind, { title: string; note: string; Icon: typeof Lock }> = {
  PERSONAL: { title: 'Private', note: 'Only you can open them', Icon: Lock },
  COMPANY: { title: 'Companies', note: 'Read by the people of the company, and of those beneath it', Icon: Building2 },
  DEPARTMENT: { title: 'Departments', note: 'Read and added to by the people of the department', Icon: Users },
  PROJECT: { title: 'Projects', note: 'Follow the people of the project', Icon: FolderKanban },
};
const isPlaceKind = (v: unknown): v is Kind => typeof v === 'string' && Object.hasOwn(KINDS, v);
export const placeLink = ({ kind, id }: { kind: Kind; id?: string }, folderId?: string) =>
  `/documents?${new URLSearchParams({ view: 'library', kind, ...(kind === 'PERSONAL' || !id ? {} : { place: id }), ...(folderId ? { folder: folderId } : {}) })}`;
const linkStyle = 'font-medium text-primary underline-offset-2 hover:underline';

export const useRefreshLibrary = () => {
  const queries = useQueryClient();
  return () => Promise.all([queries.invalidateQueries({ queryKey: ['library'] }), queries.invalidateQueries({ queryKey: ['files'] })]);
};

/** What the address asks for: one place, or the list of them. */
export function Library({ kind, place, folder }: { kind?: string; place?: string; folder?: string }) {
  return isPlaceKind(kind) ? <LibraryPlace key={`${kind}|${place}|${folder}`} kind={kind} placeId={place} folderId={folder} /> : <LibraryPlaces />;
}

/** Every place whose files one may open. */
function LibraryPlaces() {
  const places = useQuery({ queryKey: ['library', 'places'], queryFn: () => api<Schemas['LibraryPlaceListDto']>('/library/places') });
  return (
    <>
      <PageHeader title="Documents" description="Folders of your own, your company, your department and your projects. Every version of a document is kept." actions={<ViewSwitch views={DOCUMENT_VIEWS} current="Library" />} />
      <QueryView query={places} rows={6}>
        {({ items }) => (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
            {(Object.keys(KINDS) as Kind[]).map((kind) => {
              const { title, note, Icon } = KINDS[kind];
              const here = items.filter((p) => p.kind === kind);
              return here.length ? (
                <Panel key={kind} title={title} note={note}>
                  <ul aria-label={title} className="divide-y divide-line">
                    {here.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                        <Icon aria-hidden className="size-5 shrink-0 text-muted" />
                        <Link href={placeLink(p)} className={`${linkStyle} min-w-0 flex-1 break-words`}>
                          {p.name}
                        </Link>
                        <span className="shrink-0 text-sm text-muted">{plural(p.documents, 'document')}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              ) : null;
            })}
          </div>
        )}
      </QueryView>
    </>
  );
}

/** The way to a folder or document, each step a link. */
export function PathTo({ place, path, last }: { place: Place; path: Schemas['FolderRefDto'][]; last?: boolean }) {
  const steps = [{ name: 'Library', href: '/documents?view=library' }, { name: place.name, href: placeLink(place) }, ...path.map((f) => ({ name: f.name, href: placeLink(place, f.id) }))];
  return (
    <nav aria-label="Folders" className="mb-4">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
        {steps.map((s, i) => (
          <li key={s.href} className="flex min-w-0 items-center gap-1.5">
            {i ? <ChevronRight aria-hidden className="size-4 shrink-0 text-muted" /> : null}
            {last && i === steps.length - 1 ? <span aria-current="page" className="font-medium break-words">{s.name}</span> : <Link href={s.href} className={`${linkStyle} break-words`}>{s.name}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function LibraryPlace({ kind, placeId, folderId }: { kind: Kind; placeId?: string; folderId?: string }) {
  const refresh = useRefreshLibrary();
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ term: '', page: 1 });
  const page = paging.term === term ? paging.page : 1;
  const query = { kind, placeId, folderId, search: term, page, pageSize: 50 };
  const contents = useQuery({ queryKey: ['library', 'contents', query], queryFn: () => api<Schemas['LibraryContentsDto']>('/library/contents', { query }), placeholderData: keepPreviousData });

  const uploads = `library:${kind}:${placeId ?? ''}:${folderId ?? ''}`;
  const { ready, busy } = useUploadsOf(uploads);
  const add = useMutation({
    mutationFn: async () => {
      const files = (useUploads.getState()[uploads] ?? []).flatMap((u) => u.done ?? []);
      if (!files.length) return;
      await api('/library/documents', { method: 'POST', body: { kind, placeId, folderId, fileIds: files.map((f) => f.id) } });
      clearUploads(uploads, files);
      await refresh();
      toast(files.length === 1 ? 'The document was added' : `${files.length} documents were added`);
    },
  });
  const take = (files: File[]) => void addFiles(uploads, files, { most: 10 }).then(() => add.mutate());

  return (
    <QueryView query={contents} rows={8}>
      {({ place, path, folders, ...docs }) => {
        const body = (
          <Panel
            title={path.at(-1)?.name ?? place.name}
            note={KINDS[place.kind].note}
            actions={
              place.canWrite ? (
                <>
                  <FormDialog
                    trigger="New folder"
                    title="New folder"
                    submit="Create"
                    onSubmit={async ({ name }) => {
                      await api('/library/folders', { method: 'POST', body: { kind, placeId, parentId: folderId, name } });
                      await refresh();
                    }}
                  >
                    <Field label="Name">
                      <Input name="name" required maxLength={120} />
                    </Field>
                  </FormDialog>
                  <FileButton label="Add documents" disabled={busy || add.isPending} onFiles={take} />
                </>
              ) : null
            }
          >
            <div className="border-b border-line p-4">
              <Field label={`Find in ${place.name}`} className="max-w-md">
                <Input type="search" placeholder="Part of its name" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
              </Field>
            </div>
            <FormError error={add.error} />
            <Uploads name={uploads} className="border-b border-line p-5" />
            {ready.length && add.isError ? (
              <div className="p-5">
                <Button size="sm" variant="secondary" busy={add.isPending} onClick={() => add.mutate()}>
                  Try to add them again
                </Button>
              </div>
            ) : null}
            {folders.length ? (
              <ul aria-label="Folders here" className="divide-y divide-line border-b border-line">
                {folders.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <Folder aria-hidden className="size-5 shrink-0 text-muted" />
                    <Link href={placeLink(place, f.id)} className={`${linkStyle} min-w-0 flex-1 break-words`}>
                      {f.name}
                    </Link>
                    <span className="text-sm text-muted">{f.holds ? plural(f.holds, 'item') : 'Empty'}</span>
                    {place.canWrite ? <FolderActions place={place} folder={f} parentId={folderId ?? null} /> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {docs.items.length ? (
              <>
                <Table caption="Documents" head={['Name', 'Version', 'Changed', 'By', { name: 'Download', cell: <span className="sr-only">Download</span> }]}>
                  {docs.items.map((d) => (
                    <tr key={d.id}>
                      <td className="min-w-56">
                        <span className="flex items-center gap-2.5">
                          <FileKind mime={d.file.mime} />
                          <span className="min-w-0">
                            <Link href={`/documents/${d.id}`} className={`${linkStyle} break-words`}>
                              {d.name}
                            </Link>
                            {term && d.folder ? <span className="block text-sm text-muted">In {d.folder.name}</span> : null}
                          </span>
                        </span>
                      </td>
                      <td className="tabular-nums">{d.version}</td>
                      <td className="whitespace-nowrap">{formatDate(d.updatedAt)}, {formatSize(d.file.size)}</td>
                      <td>{d.file.uploadedBy ? fullName(d.file.uploadedBy) : <span className="text-muted">A former colleague</span>}</td>
                      <td>
                        <DownloadButton file={d.file} name={d.name} />
                      </td>
                    </tr>
                  ))}
                </Table>
                <Pager {...docs} noun={['document', 'documents']} onPage={(n) => setPaging({ term, page: n })} />
              </>
            ) : (
              <EmptyState title={term ? 'No documents match.' : folders.length ? 'No documents beside the folders.' : 'Nothing here yet.'}>{!term && place.canWrite ? 'Choose files, or drop them here.' : null}</EmptyState>
            )}
          </Panel>
        );
        return (
          <>
            <PageHeader title="Documents" actions={<ViewSwitch views={DOCUMENT_VIEWS} current="Library" />} />
            <PathTo place={place} path={path} last />
            {place.canWrite ? <DropArea onFiles={take}>{body}</DropArea> : body}
            {place.canWrite && !folderId ? <Bin place={place} /> : null}
          </>
        );
      }}
    </QueryView>
  );
}

/** Where something can be moved to within its place. Loaded once the dialog is open. */
export function FolderField({ place, name, current, without }: { place: Place; name: string; current: string | null; without?: string }) {
  const query = { kind: place.kind, placeId: place.kind === 'PERSONAL' ? undefined : place.id };
  const folders = useQuery({ queryKey: ['library', 'folders', query], queryFn: () => api<Schemas['FolderListDto']>('/library/folders', { query }) });
  return (
    <QueryView query={folders} rows={1}>
      {({ items }) => {
        // Not into itself, nor into what is in it.
        const hidden = new Set<string | null>(without ? [without] : []);
        for (const f of items) if (hidden.has(f.parentId)) hidden.add(f.id);
        return (
          <Field label="Folder">
            <Select name={name} defaultValue={current ?? ''}>
              <option value="">{place.name}, at the top</option>
              {items.filter((f) => !hidden.has(f.id)).map((f) => (
                <option key={f.id} value={f.id}>
                  {'\u2003'.repeat(f.depth)}{f.name}
                </option>
              ))}
            </Select>
          </Field>
        );
      }}
    </QueryView>
  );
}

function FolderActions({ place, folder: f, parentId }: { place: Place; folder: Schemas['FolderDto']; parentId: string | null }) {
  const refresh = useRefreshLibrary();
  const [open, setOpen] = useState(false);
  return (
    <span className="flex gap-1">
      <FormDialog
        trigger="Change"
        variant="ghost"
        label={`Change the folder ${f.name}`}
        title="Rename or move this folder"
        submit="Save"
        onOpenChange={setOpen}
        onSubmit={async ({ name, parent }) => {
          await api(`/library/folders/${f.id}`, { method: 'PATCH', body: { name, parentId: parent === undefined ? undefined : parent || null } });
          await refresh();
        }}
      >
        <Field label="Name">
          <Input name="name" required maxLength={120} defaultValue={f.name} />
        </Field>
        {open ? <FolderField place={place} name="parent" current={parentId} without={f.id} /> : null}
      </FormDialog>
      {f.holds ? null : (
        <ConfirmButton
          trigger="Delete"
          variant="ghost"
          label={`Delete the folder ${f.name}`}
          title={`Delete ${f.name}?`}
          description="The folder is empty. Documents that were deleted from it come back at the top if you restore them."
          confirm="Delete"
          onConfirm={async () => {
            await api(`/library/folders/${f.id}`, { method: 'DELETE' });
            await refresh();
          }}
        />
      )}
    </span>
  );
}

function Bin({ place }: { place: Place }) {
  const refresh = useRefreshLibrary();
  const query = { kind: place.kind, placeId: place.kind === 'PERSONAL' ? undefined : place.id };
  const bin = useQuery({ queryKey: ['library', 'bin', query], queryFn: () => api<Schemas['LibraryBinDto']>('/library/bin', { query }) });
  const restore = useMutation({
    mutationFn: async (d: Doc) => {
      await api(`/library/documents/${d.id}/restore`, { method: 'POST' });
      await refresh();
      toast(`${d.name} is back`);
    },
  });
  if (!bin.data?.total) return null;
  return (
    <Panel title="Bin" note="Deleted for good after 30 days" className="mt-5">
      <FormError error={restore.error} />
      <ul aria-label="Bin" className="divide-y divide-line">
        {bin.data.items.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <FileKind mime={d.file.mime} />
            <span className="min-w-0 flex-1">
              <span className="block font-medium break-words">{d.name}</span>
              {d.deletedAt ? <span className="block text-sm text-muted">Deleted {formatDate(d.deletedAt)}</span> : null}
            </span>
            <Button size="sm" variant="secondary" aria-label={`Bring back ${d.name}`} busy={restore.isPending && restore.variables.id === d.id} onClick={() => restore.mutate(d)}>
              Bring back
            </Button>
            {place.canManage ? (
              <ConfirmButton
                trigger="Delete for good"
                variant="ghost"
                label={`Delete for good: ${d.name}`}
                title={`Delete ${d.name} for good?`}
                description={`${d.version === 1 ? 'It' : `All ${d.version} versions`} cannot be brought back after this.`}
                confirm="Delete for good"
                onConfirm={async () => {
                  await api(`/library/documents/${d.id}/forever`, { method: 'DELETE' });
                  await refresh();
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
