'use client';

import { RotateCcw } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import type { Schemas } from '@/shared/lib/api';
import { usePreferences } from '@/shared/lib/preferences';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { Field, Select } from '@/shared/ui/form';
import { Button } from '@/shared/ui/primitives';
import { useDepartments } from './pickers';

const DUE: [Schemas['TaskDue'], string][] = [
  ['NEXT_7_DAYS', 'Next 7 days'],
  ['LAST_7_DAYS', 'Last 7 days'],
  ['OVERDUE', 'Overdue'],
];

/**
 * The department and due date chosen, kept in the address so that Back and shared links keep them.
 * A department outside the company chosen counts for nothing.
 */
export function useWorkFilters() {
  const organisationId = useOrganisationFilter();
  const params = useSearchParams();
  const { data } = useDepartments(organisationId);
  const departments = data?.filter((d) => !d.archived) ?? [];
  const asked = params.get('departmentId') ?? '';
  const departmentId = (!data || departments.some((d) => d.id === asked) ? asked : '') || undefined;
  const due = DUE.find(([value]) => value === params.get('due'))?.[0];
  /** The address of a list that shows the same choice. Only tasks have a due date to go by. */
  const to = (path: string, tasks = false) => {
    const [at, query] = path.split('?');
    const next = new URLSearchParams(query);
    if (departmentId) next.set('departmentId', departmentId);
    if (tasks && due) next.set('due', due);
    return next.size ? `${at}?${next}` : at!;
  };
  return { organisationId, departments, departmentId, due, to };
}

function choose(change: { departmentId?: string; due?: string }) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(change)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  window.history.replaceState(null, '', url);
}

/** Lists follow the company in the navigation, so only the dashboard repeats it here. */
export function WorkFilters({ company, tasks }: { company?: boolean; tasks?: boolean }) {
  const { organisationId, departments, departmentId = '', due = '' } = useWorkFilters();
  const setOrganisation = usePreferences((s) => s.setOrganisation);
  const companies = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const names = [...new Set(departments.map((d) => d.organisationName))];
  const chosen = Boolean(departmentId || (tasks && due) || (company && organisationId));
  return (
    <section aria-label="Filters" className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-3 shadow-card *:min-w-36 *:flex-1 *:last:flex-none sm:*:max-w-64">
      {company && companies.length > 1 ? (
        <Field label="Company">
          <Select
            value={organisationId}
            onChange={(e) => {
              setOrganisation(e.target.value);
              choose({ departmentId: '' });
            }}
          >
            <option value="">All companies</option>
            {companies.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field label="Department">
        <Select value={departmentId} onChange={(e) => choose({ departmentId: e.target.value })}>
          <option value="">All departments</option>
          {names.map((name) => (
            <optgroup key={name} label={name}>
              {departments.filter((d) => d.organisationName === name).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      {tasks ? (
        <Field label="Task due">
          <Select value={due} onChange={(e) => choose({ due: e.target.value })}>
            <option value="">All dates</option>
            {DUE.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Button
        variant="secondary"
        disabled={!chosen}
        onClick={() => {
          if (company) setOrganisation('');
          choose({ departmentId: '', due: '' });
        }}
      >
        <RotateCcw aria-hidden /> Reset
      </Button>
    </section>
  );
}
