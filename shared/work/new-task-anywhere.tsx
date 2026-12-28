'use client';

import { useQuery } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { Loading } from '../ui/data';
import { Field, Select } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { Notice } from '../ui/primitives';
import { toast } from '../ui/toast';
import { TaskFields, useCreateTask } from './task-form';

/** A task belongs to a project, which decides who can do it. The one on screen is chosen already. */
export function NewTaskAnywhere({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const here = /^\/projects\/([^/]+)/.exec(usePathname())?.[1] ?? '';
  const [projectId, setProjectId] = useState(here);
  const createTask = useCreateTask();
  const projects = useQuery({
    queryKey: ['projects', 'choice'],
    queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { state: 'OPEN', pageSize: 100 } }),
  });
  const project = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api<Schemas['ProjectDto']>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });
  const chosen = projectId ? project.data : undefined;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Create a task"
      submit="Create task"
      onSubmit={async (values, data) => {
        if (!chosen) throw new Error('Choose a project first.');
        const task = await createTask(chosen.id, values, data);
        toast(`${task.ref} created`);
      }}
    >
      <Field label="Project" hint={projects.data && !projects.data.items.length ? 'You are not in any open project yet. A project manager can add you to one.' : undefined}>
        <Select required value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Choose one</option>
          {projects.data?.items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}, {p.organisation.name}
            </option>
          ))}
        </Select>
      </Field>
      {projectId && project.isPending ? <Loading rows={4} /> : null}
      {project.isError ? <Notice tone="bad">That project could not be loaded.</Notice> : null}
      {chosen ? chosen.canContribute ? <TaskFields key={chosen.id} project={chosen} /> : <Notice tone="warn">You can read this project but not add tasks to it.</Notice> : null}
    </FormDialog>
  );
}
