'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { Field, Input } from '@/shared/ui/form';
import { FileCard } from '@/shared/ui/files';
import { PageHeader, Panel } from '@/shared/ui/primitives';
import { ViewSwitch } from '@/shared/work/timeline';
import { DOCUMENT_VIEWS } from './library';

/** Files stay with the task, conversation or report they were added to, and so does who may open them. */
export function Documents() {
  return (
    <>
      <PageHeader title="Documents" description="Every file you can open, from tasks, conversations, daily reports and the library." actions={<ViewSwitch views={DOCUMENT_VIEWS} current="All files" />} />
      <FileList organisationId={useOrganisationFilter()} />
    </>
  );
}

export function FileList({ organisationId, projectId }: { organisationId?: string; projectId?: string }) {
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = `${organisationId}|${projectId}|${term}`;
  const page = paging.key === key ? paging.page : 1;
  const files = useQuery({
    queryKey: ['files', { organisationId, projectId, term, page }],
    queryFn: () => api<Schemas['DocumentPageDto']>('/files', { query: { organisationId, projectId, search: term, page, pageSize: 24 } }),
    placeholderData: keepPreviousData,
  });
  return (
      <Panel>
        <div className="border-b border-line p-4">
          <Field label="Find a file" className="max-w-md">
            <Input type="search" placeholder="Part of its name" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
        </div>
        <QueryView query={files} rows={6}>
          {(data) =>
            data.items.length ? (
              <>
                <ul aria-label="Documents" className="grid gap-3 bg-canvas p-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 *:grid">
                  {data.items.map((f) => (
                    <li key={f.id} className="min-w-0">
                      <FileCard file={f}>
                        <p className="min-w-0 truncate">
                          <Link href={f.link} title={f.place} className="font-medium text-primary underline-offset-2 hover:underline">
                            {f.place}
                          </Link>
                        </p>
                        <p>{formatDate(f.createdAt)}</p>
                      </FileCard>
                    </li>
                  ))}
                </ul>
                <Pager {...data} noun={['file', 'files']} onPage={(n) => setPaging({ key, page: n })} />
              </>
            ) : (
              <EmptyState title={term ? 'No files match.' : 'No files yet.'}>{term ? null : projectId ? 'Files added to its tasks and its channel, or to its place in the library, are listed here.' : 'Files added to your tasks and conversations are listed here.'}</EmptyState>
            )
          }
        </QueryView>
      </Panel>
  );
}
