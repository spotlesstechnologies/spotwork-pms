'use client';

import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { Field, Select } from '@/shared/ui/form';
import { Button } from '@/shared/ui/primitives';

interface Share {
  person: Schemas['PersonRefDto'];
  canEdit: boolean;
}

/** Who reads something of one's own, and who may change it. The form around it asks for the list with `chosenShares`. */
export function ShareFields({ shares, editLabel = 'Can change it' }: { shares: Share[]; editLabel?: string }) {
  const me = useMe();
  const [chosen, setChosen] = useState(shares);
  const people = useQuery({ queryKey: ['employees', 'picker', { organisationId: undefined }], queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { pageSize: 100 } }) });
  const left = (people.data?.items ?? []).filter((p) => p.id !== me.id && !chosen.some((c) => c.person.id === p.id));
  return (
    <>
      {chosen.length ? (
        <ul aria-label="Shared with" className="divide-y divide-line rounded-md border border-line">
          {chosen.map(({ person, canEdit }) => (
            <li key={person.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 font-medium break-words">{fullName(person)}</span>
              <Select name={`share-${person.id}`} aria-label={`What ${fullName(person)} may do`} className="w-40" defaultValue={canEdit ? 'edit' : 'read'}>
                <option value="read">Can only look</option>
                <option value="edit">{editLabel}</option>
              </Select>
              <Button variant="ghost" size="icon" aria-label={`Stop sharing with ${fullName(person)}`} onClick={() => setChosen(chosen.filter((c) => c.person.id !== person.id))}>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">Shared with nobody yet.</p>
      )}
      <Field label="Add someone">
        <Select
          value=""
          onChange={(e) => {
            const person = left.find((p) => p.id === e.target.value);
            if (person) setChosen([...chosen, { person, canEdit: false }]);
          }}
        >
          <option value="">Choose a colleague</option>
          {left.map((p) => (
            <option key={p.id} value={p.id}>
              {fullName(p)}
              {p.jobTitle ? `, ${p.jobTitle}` : ''}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}

export const chosenShares = (data: FormData) => [...data].flatMap(([name, value]) => (name.startsWith('share-') ? [{ personId: name.slice('share-'.length), canEdit: value === 'edit' }] : []));
