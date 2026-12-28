'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { Field, Select } from '@/shared/ui/form';
import { PageHeader } from '@/shared/ui/primitives';
import { AllAutomations, NewAutomation } from '@/shared/work/automations';
import { useProject } from '@/shared/work/use-project';

export function Automations() {
  const [projectId, setProjectId] = useState('');
  const projects = useQuery({ queryKey: ['projects', 'choice'], queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { state: 'OPEN', pageSize: 100 } }) });
  return (
    <>
      <PageHeader
        title="Automation Centre"
        description="What happens by itself in the projects you manage, and whether it works."
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Add to">
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Choose a project</option>
                {projects.data?.items.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            {projectId ? <AddTo key={projectId} projectId={projectId} /> : null}
          </div>
        }
      />
      <AllAutomations />
    </>
  );
}

function AddTo({ projectId }: { projectId: string }) {
  const { data } = useProject(projectId);
  if (!data) return null;
  return data.canManage ? <NewAutomation project={data} size="md" /> : <p className="py-2 text-sm text-muted">Only its managers can add one.</p>;
}
