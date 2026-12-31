'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDateTime, formatSize, fullName } from '@/shared/lib/format';
import { addFiles, clearUploads, useUploads, useUploadsOf } from '@/shared/lib/uploads';
import { QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { DownloadButton, FileButton, Uploads } from '@/shared/ui/files';
import { Field, FormError, Input } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Button, Facts, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { FolderField, PathTo, placeLink, useRefreshLibrary } from './library';

type Detail = Schemas['LibraryDocumentDetailDto'];

/** One document of the library, with every version of it. */
export function LibraryDocument({ id }: { id: string }) {
  const document = useQuery({ queryKey: ['library', 'document', id], queryFn: () => api<Detail>(`/library/documents/${id}`) });
  return (
    <QueryView query={document} rows={8}>
      {(d) => (
        <>
          <PageHeader title={d.name} actions={<Actions d={d} />} />
          <PathTo place={d.place} path={d.path} />
          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[2fr_1fr]">
            <Versions d={d} />
            <Panel title="About">
              <div className="p-5">
                <Facts
                  items={[
                    ['Current version', String(d.version)],
                    ['Size', formatSize(d.file.size)],
                    ['Changed', formatDateTime(d.updatedAt)],
                    ['First added', `${formatDateTime(d.createdAt)}${d.createdBy ? ` by ${fullName(d.createdBy)}` : ''}`],
                  ]}
                />
              </div>
            </Panel>
          </div>
        </>
      )}
    </QueryView>
  );
}

function Actions({ d }: { d: Detail }) {
  const refresh = useRefreshLibrary();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {d.place.canWrite ? (
        <FormDialog
          trigger="Rename or move"
          title="Rename or move this document"
          submit="Save"
          onOpenChange={setOpen}
          onSubmit={async ({ name, folder }) => {
            await api(`/library/documents/${d.id}`, { method: 'PATCH', body: { name, folderId: folder === undefined ? undefined : folder || null } });
            await refresh();
          }}
        >
          <Field label="Name">
            <Input name="name" required maxLength={200} defaultValue={d.name} />
          </Field>
          {open ? <FolderField place={d.place} name="folder" current={d.folder?.id ?? null} /> : null}
        </FormDialog>
      ) : null}
      {d.canDelete ? (
        <ConfirmButton
          trigger="Delete"
          title={`Delete ${d.name}?`}
          description="It goes to the bin with all its versions, and can be brought back for 30 days."
          confirm="Delete"
          onConfirm={async () => {
            await api(`/library/documents/${d.id}`, { method: 'DELETE' });
            router.push(placeLink(d.place, d.folder?.id));
            await refresh();
          }}
        />
      ) : null}
      <DownloadButton file={d.file} name={d.name}>
        Download
      </DownloadButton>
    </div>
  );
}

function Versions({ d }: { d: Detail }) {
  const refresh = useRefreshLibrary();
  const uploads = `library:version:${d.id}`;
  const { items, ready } = useUploadsOf(uploads);
  const [note, setNote] = useState('');
  const add = useMutation({
    mutationFn: async () => {
      const [file] = (useUploads.getState()[uploads] ?? []).flatMap((u) => u.done ?? []);
      if (!file) return;
      await api(`/library/documents/${d.id}/versions`, { method: 'POST', body: { fileId: file.id, note } });
      clearUploads(uploads, [file]);
      setNote('');
      await refresh();
      toast('The new version was added');
    },
  });
  return (
    <Panel title="Versions" note="All are kept" actions={d.place.canWrite && !items.length ? <FileButton label="Add a new version" onFiles={(files) => void addFiles(uploads, files.slice(0, 1), { most: 1 })} /> : null}>
      <Uploads name={uploads} className="px-5 pt-5" />
      {ready.length ? (
        <form
          className="grid gap-4 border-b border-line p-5"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Field label="What changed" hint="Optional">
            <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <FormError error={add.error} />
          <Button type="submit" className="justify-self-start" busy={add.isPending}>
            Save as version {d.version + 1}
          </Button>
        </form>
      ) : null}
      <Table caption="Versions" head={['Version', 'Added', 'What changed', { name: 'Open', cell: <span className="sr-only">Open</span> }]}>
        {d.versions.map((v) => (
          <tr key={v.number}>
            <td className="whitespace-nowrap">
              <span className="font-medium tabular-nums">{v.number}</span> {v.number === d.version ? <Badge tone="good">Current</Badge> : null}
            </td>
            <td className="min-w-44">
              {formatDateTime(v.createdAt)}
              <span className="block text-sm text-muted">{v.by ? fullName(v.by) : 'A former colleague'}, {formatSize(v.file.size)}</span>
            </td>
            <td className="min-w-40 break-words">{v.restores ? `Version ${v.restores} again` : v.note}</td>
            <td>
              <span className="flex items-center gap-1">
                <DownloadButton file={v.file} label={`Download version ${v.number}`} />
                {d.place.canWrite && v.file.id !== d.file.id ? (
                  <ConfirmButton
                    trigger="Use again"
                    variant="ghost"
                    tone="primary"
                    label={`Use again: version ${v.number}`}
                    title={`Use version ${v.number} again?`}
                    description={`It becomes version ${d.version + 1}, the current one. Versions 1 to ${d.version} stay as they are.`}
                    confirm="Use again"
                    onConfirm={async () => {
                      await api(`/library/documents/${d.id}/versions/${v.number}/restore`, { method: 'POST' });
                      await refresh();
                    }}
                  />
                ) : null}
              </span>
            </td>
          </tr>
        ))}
      </Table>
    </Panel>
  );
}
