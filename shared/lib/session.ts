'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, currentClient, type Schemas, setAccessToken } from './api';
import { forgetVisits } from './recent';

export type Me = Schemas['MeDto'];

/** `data` is null when nobody is signed in. */
export function useSession() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async (): Promise<Me | null> => {
      try {
        return await api<Me>('/auth/me');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

/** For screens inside the shell, which only renders once someone is signed in. */
export function useMe(): Me {
  const { data } = useSession();
  if (!data) throw new Error('useMe() needs a signed-in session');
  return data;
}

/** Decides what to show. The API decides what is allowed. */
export const useCan = () => {
  const { permissions } = useMe();
  return (permission: string) => permissions.includes(permission);
};

export function useSessionActions() {
  const queries = useQueryClient();
  return {
    begin: async (token: string) => {
      setAccessToken(token);
      // Keep the session query itself: the mounted sign-in screen is watching it.
      queries.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      await queries.refetchQueries({ queryKey: ['me'] });
    },
    signOut: async () => {
      await api('/auth/logout', { method: 'POST', body: { client: currentClient() }, anonymous: true });
      setAccessToken(null);
      forgetVisits();
      queries.clear();
      // A full load drops everything this person's session left in memory.
      window.location.assign('/sign-in');
    },
  };
}
