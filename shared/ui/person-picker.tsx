'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../lib/api';
import { fullName } from '../lib/format';
import { Field, Select } from './form';

export function PersonPicker({ name, label, organisationId, defaultValue, exclude = [], required }: {
  name: string;
  label: string;
  organisationId?: string;
  defaultValue?: { id: string; firstName: string; lastName: string } | null;
  exclude?: string[];
  required?: boolean;
}) {
  const people = useQuery({
    queryKey: ['employees', 'picker', { organisationId }],
    queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { organisationId, pageSize: 100 } }),
  });
  const options = (people.data?.items ?? []).filter((p) => !exclude.includes(p.id));
  const missing = defaultValue && !options.some((p) => p.id === defaultValue.id) ? [defaultValue] : [];
  const more = (people.data?.total ?? 0) > 100;
  return (
    <Field label={label} hint={more ? 'Showing the first 100 people. Choose an organisation to narrow the list.' : undefined}>
      <Select key={people.isSuccess ? 'ready' : 'loading'} name={name} required={required} defaultValue={defaultValue?.id ?? ''}>
        <option value="">{required ? 'Choose someone' : 'Nobody'}</option>
        {[...missing, ...options].map((p) => (
          <option key={p.id} value={p.id}>
            {fullName(p)}
          </option>
        ))}
      </Select>
    </Field>
  );
}
