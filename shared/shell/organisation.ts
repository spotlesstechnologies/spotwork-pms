'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../lib/api';
import { usePreferences } from '../lib/preferences';
import { useMe } from '../lib/session';

export const useOrganisations = () => {
  const { permissions } = useMe();
  return useQuery({
    queryKey: ['organisations'],
    queryFn: () => api<Schemas['OrganisationDto'][]>('/organisations'),
    enabled: permissions.includes('organisation.read'),
  });
};

/** The chosen organisation, or empty when it is no longer one this person can see. */
export function useOrganisationFilter(): string {
  const id = usePreferences((s) => s.organisationId);
  const { data } = useOrganisations();
  return data?.some((o) => o.id === id && !o.archived) ? id : '';
}
