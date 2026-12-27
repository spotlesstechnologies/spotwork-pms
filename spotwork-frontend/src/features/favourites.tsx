'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { NavEntry, NavGroup } from '@/shared/shell/sidebar';
import { Button, Spot } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

const useFavourites = () =>
  useQuery({
    queryKey: ['projects', 'favourites'],
    queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { favourite: true, pageSize: 100 } }),
    staleTime: 60_000,
  });

/** Under the main navigation. */
export function Favourites() {
  const { data } = useFavourites();
  if (!data?.items.length) return null;
  return (
    <NavGroup title="Favourites">
      {data.items.slice(0, 8).map((p) => (
        <NavEntry key={p.id} href={`/projects/${p.id}`} mark={<Spot colour={p.organisation.colour} />}>
          {p.name}
        </NavEntry>
      ))}
    </NavGroup>
  );
}

export function FavouriteButton({ project }: { project: { id: string; name: string } }) {
  const queries = useQueryClient();
  const chosen = useFavourites().data?.items.some((p) => p.id === project.id) ?? false;
  const turn = useMutation({
    mutationFn: () => api(`/projects/${project.id}/favourite`, { method: 'POST', body: { favourite: !chosen } }),
    onSuccess: () => queries.invalidateQueries({ queryKey: ['projects'] }),
    onError: () => toast('That did not work. Try again.'),
  });
  return (
    <Button variant="ghost" size="icon" className="size-8" aria-pressed={chosen} aria-label={`Favourite ${project.name}`} busy={turn.isPending} onClick={() => turn.mutate()}>
      <Star aria-hidden className={cn(chosen ? 'fill-(--work-pending) text-(--work-pending)' : 'text-muted')} />
    </Button>
  );
}
