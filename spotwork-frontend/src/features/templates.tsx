'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName, plural } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { OrgName, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

type Template = Schemas['ProjectTemplateDto'];
const KEY = ['templates'];

function useTemplates() {
  const mayCreate = useCan()('project.create');
  return useQuery({ queryKey: KEY, queryFn: () => api<Template[]>('/project-templates'), enabled: mayCreate });
}

const holds = (t: Template) =>
  [t.taskCount ? plural(t.taskCount, 'task') : 'No tasks', t.milestoneCount ? plural(t.milestoneCount, 'milestone') : ''].filter(Boolean).join(', ');

/** In the form for a new project. Hidden until there is a template to choose. */
export function TemplateField() {
  const templates = useTemplates().data ?? [];
  if (!templates.length) return null;
  return (
    <Field label="Start from" hint="A template's dates count from the day the project starts, or from today.">
      <Select name="templateId" defaultValue="">
        <option value="">An empty project</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} ({holds(t).toLowerCase()})
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function TemplatesPanel() {
  const queries = useQueryClient();
  const templates = useTemplates().data ?? [];
  if (!templates.length) return null;
  return (
    <div className="mt-6">
      <Panel title="Templates">
        <ul aria-label="Templates" className="divide-y divide-line">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="font-medium break-words">{t.name}</h3>
                {t.description ? <p className="max-w-prose break-words whitespace-pre-wrap">{t.description}</p> : null}
                <p className="flex flex-wrap items-center gap-x-4 text-sm text-muted">
                  <OrgName org={t.organisation} />
                  <span>{holds(t)}</span>
                  <span>
                    Saved {formatDate(t.createdAt)}
                    {t.createdBy ? ` by ${fullName(t.createdBy)}` : ''}
                  </span>
                </p>
              </div>
              {t.canDelete ? (
                <ConfirmButton
                  variant="ghost"
                  trigger="Delete"
                  label={`Delete template ${t.name}`}
                  title={`Delete ${t.name}?`}
                  description="Projects that started from it do not change."
                  confirm="Delete template"
                  onConfirm={async () => {
                    await api(`/project-templates/${t.id}`, { method: 'DELETE' });
                    await queries.invalidateQueries({ queryKey: KEY });
                    toast('Template deleted');
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

export function SaveTemplate({ project: p }: { project: Schemas['ProjectDto'] }) {
  const queries = useQueryClient();
  return (
    <FormDialog
      trigger="Save as template"
      title="Save as a template"
      description={`Everyone who creates projects in ${p.organisation.name} will see it. People, comments, costs, risks and sprints are left out.`}
      submit="Save template"
      onSubmit={async ({ name, description }, data) => {
        await api(`/projects/${p.id}/template`, { method: 'POST', body: { name, description, includeTasks: data.has('includeTasks') } });
        await queries.invalidateQueries({ queryKey: KEY });
        toast('Template saved');
      }}
    >
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={120} defaultValue={p.name} />
      </Field>
      <Field label="When should people use it?">
        <Textarea name="description" maxLength={1000} />
      </Field>
      <Checkbox
        name="includeTasks"
        defaultChecked
        label="Include the tasks"
        hint="Titles, descriptions and checklists are copied word for word, so check that they hold nothing private."
      />
    </FormDialog>
  );
}
