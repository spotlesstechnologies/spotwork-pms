'use client';

import { useMutation } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { addFiles, clearUploads, useUploads, useUploadsOf } from '@/shared/lib/uploads';
import { EmptyState } from '@/shared/ui/data';
import { FormError } from '@/shared/ui/form';
import { DropArea, FileButton, FileList, Uploads } from '@/shared/ui/files';
import { Button, Panel } from '@/shared/ui/primitives';
import { useRefreshWork } from './task-form';

/** Files are added to the task as soon as they have arrived. */
export function TaskFiles({ task }: { task: Schemas['TaskDto'] }) {
  const refresh = useRefreshWork();
  const name = `task:${task.id}`;
  const { ready, busy } = useUploadsOf(name);
  const add = useMutation({
    mutationFn: async () => {
      const files = (useUploads.getState()[name] ?? []).flatMap((u) => u.done ?? []);
      if (!files.length) return;
      await api(`/tasks/${task.id}/files`, { method: 'POST', body: { fileIds: files.map((f) => f.id) } });
      clearUploads(name, files);
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/tasks/${task.id}/files/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  const take = (files: File[]) => void addFiles(name, files, { most: 10 }).then(() => add.mutate());
  const mayRemove = new Set(task.files.filter((f) => f.canDelete).map((f) => f.id));
  const panel = (
    <Panel title={task.files.length ? `Files, ${task.files.length}` : 'Files'} actions={task.canEdit ? <FileButton label="Add files" disabled={busy} onFiles={take} /> : null}>
      <FormError error={remove.error ?? add.error} />
      {task.files.length ? (
        <FileList label="Files" files={task.files} canRemove={(f) => mayRemove.has(f.id)} onRemove={(f) => remove.mutate(f.id)} removing={remove.isPending} />
      ) : (
        <EmptyState title="No files yet.">{task.canEdit ? 'Choose files, or drop them here.' : null}</EmptyState>
      )}
      <Uploads name={name} className="border-t border-line p-5" />
      {ready.length && add.isError ? (
        <div className="px-5 pb-5">
          <Button size="sm" variant="secondary" busy={add.isPending} onClick={() => add.mutate()}>
            Try to add them again
          </Button>
        </div>
      ) : null}
    </Panel>
  );
  return task.canEdit ? <DropArea onFiles={take}>{panel}</DropArea> : panel;
}
