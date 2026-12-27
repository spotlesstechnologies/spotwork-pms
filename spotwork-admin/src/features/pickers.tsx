'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { useOrganisations } from '@/shared/shell/app-shell';
import { Field, Select } from '@/shared/ui/form';

export const useDepartments = (organisationId?: string) =>
  useQuery({
    queryKey: ['departments', { organisationId }],
    queryFn: () => api<Schemas['DepartmentDto'][]>('/departments', { query: { organisationId } }),
  });

export const useTeams = (organisationId?: string) =>
  useQuery({
    queryKey: ['teams', { organisationId }],
    queryFn: () => api<Schemas['TeamDto'][]>('/teams', { query: { organisationId } }),
  });

/** Submits organisationId, departmentId and teamId. Empty means the whole of the level above. */
export function PlacePicker({ defaultOrganisationId = '' }: { defaultOrganisationId?: string }) {
  const organisations = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const [organisationId, setOrganisationId] = useState(defaultOrganisationId);
  const [departmentId, setDepartmentId] = useState('');
  const departments = useDepartments().data?.filter((d) => d.organisationId === organisationId && !d.archived) ?? [];
  const teams = useTeams().data?.filter((t) => t.departmentId === departmentId && !t.archived) ?? [];
  return (
    <>
      <Field label="Organisation">
        <Select
          name="organisationId"
          required
          value={organisationId}
          onChange={(e) => {
            setOrganisationId(e.target.value);
            setDepartmentId('');
          }}
        >
          <option value="">Choose one</option>
          {organisations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Department">
          <Select name="departmentId" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} disabled={!departments.length}>
            <option value="">Whole organisation</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Team">
          <Select key={departmentId} name="teamId" disabled={!teams.length}>
            <option value="">Whole department</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </>
  );
}

export function RolePicker() {
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Schemas['RoleDto'][]>('/roles') });
  return (
    <Field label="Role">
      <Select name="roleId" required defaultValue="">
        <option value="">Choose one</option>
        {roles.data?.map((r) => (
          <option key={r.id} value={r.id}>
            {r.organisationName ? `${r.name} (${r.organisationName})` : r.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}
