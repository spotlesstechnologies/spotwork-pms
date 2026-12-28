import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../lib/api';

export const useProject = (id: string) =>
  useQuery({ queryKey: ['project', id], queryFn: () => api<Schemas['ProjectDto']>(`/projects/${id}`) });
