'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { fullName } from '../lib/format';
import { useCan, useMe } from '../lib/session';
import { useOrganisations } from '../shell/organisation';
import { Checkbox, Field, Input } from '../ui/form';

type Person = Schemas['PersonRefDto'];

/** Search for people and tick them. */
export function PeopleChoice({ chosen, onChange, exclude = [], withMe, hint = 'One person, or several for a group' }: {
  chosen: Person[];
  onChange: (people: Person[]) => void;
  exclude?: string[];
  withMe?: boolean;
  hint?: string;
}) {
  const me = useMe();
  const [search, setSearch] = useState('');
  const found = useQuery({
    queryKey: ['employees', 'chat', search],
    queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { search, pageSize: 20 } }),
    placeholderData: (old) => old,
  });
  const others = (found.data?.items ?? []).filter((p) => (withMe || p.id !== me.id) && !exclude.includes(p.id) && !chosen.some((c) => c.id === p.id));
  return (
    <div className="grid gap-3">
      <Field label="Find people" hint={chosen.length ? `Chosen: ${chosen.map(fullName).join(', ')}` : hint}>
        <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or job title" />
      </Field>
      <ul aria-label="People" className="grid max-h-60 gap-1 overflow-y-auto rounded-md border border-line p-3">
        {[...chosen, ...others].map((p) => (
          <li key={p.id}>
            <Checkbox
              label={fullName(p)}
              hint={p.jobTitle}
              checked={chosen.some((c) => c.id === p.id)}
              onChange={(e) => onChange(e.target.checked ? [...chosen, p] : chosen.filter((c) => c.id !== p.id))}
            />
          </li>
        ))}
        {found.isSuccess && !others.length && !chosen.length ? <li className="text-muted">Nobody was found.</li> : null}
      </ul>
    </div>
  );
}

/** Where someone works, then any other company they may oversee. */
export function usePlaces(permission = 'channel.manage') {
  const me = useMe();
  const oversees = useCan()(permission);
  const organisations = useOrganisations().data;
  const places = new Map<string, string>();
  for (const { organisation: o, department: d } of me.memberships) {
    places.set(o.id, o.name);
    if (d) places.set(`${o.id}|${d.id}`, `${o.name}, ${d.name}`);
  }
  if (oversees) for (const o of organisations ?? []) if (!o.archived && !places.has(o.id)) places.set(o.id, o.name);
  return [...places].map(([value, name]) => ({ value, name }));
}
