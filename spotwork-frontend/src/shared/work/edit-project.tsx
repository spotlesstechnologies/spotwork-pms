'use client';

import { api, type Schemas } from '../lib/api';
import { fullName, label } from '../lib/format';
import { Field, Input, Select, Textarea } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { toast } from '../ui/toast';
import { useRefreshWork } from './task-form';

export function EditProject({ project: p }: { project: Schemas['ProjectDto'] }) {
  const refresh = useRefreshWork();
  return (
    <FormDialog
      trigger="Edit"
      title={`Edit ${p.name}`}
      submit="Save changes"
      onSubmit={async (v) => {
        await api(`/projects/${p.id}`, { method: 'PATCH', body: { ...v, startDate: v.startDate || null, dueDate: v.dueDate || null } });
        await refresh();
        toast('Project saved');
      }}
    >
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={120} defaultValue={p.name} />
      </Field>
      <Field label="What is it for?">
        <Textarea name="description" maxLength={5000} defaultValue={p.description} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Stage">
          <Select name="status" defaultValue={p.status}>
            {(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Health">
          <Select name="health" defaultValue={p.health}>
            {(['ON_TRACK', 'AT_RISK', 'OFF_TRACK'] as const).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Starts">
          <Input type="date" name="startDate" defaultValue={p.startDate?.slice(0, 10)} />
        </Field>
        <Field label="Due">
          <Input type="date" name="dueDate" defaultValue={p.dueDate?.slice(0, 10)} />
        </Field>
      </div>
      <Field label="Owner" hint="Choose from the project's people. The owner can always manage the project.">
        <Select name="ownerId" defaultValue={p.owner?.id}>
          {p.members.map((m) => (
            <option key={m.id} value={m.id}>
              {fullName(m)}
            </option>
          ))}
        </Select>
      </Field>
    </FormDialog>
  );
}
