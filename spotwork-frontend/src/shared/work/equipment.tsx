'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '../lib/api';
import { formatDate } from '../lib/format';
import { EmptyState, QueryView } from '../ui/data';
import { Badge, Button, Panel, type Tone } from '../ui/primitives';
import { toast } from '../ui/toast';

export const EQUIPMENT_KINDS: Record<Schemas['EquipmentKind'], string> = {
  LAPTOP: 'Laptop',
  COMPUTER: 'Computer',
  PHONE: 'Phone',
  TABLET: 'Tablet',
  SCREEN: 'Screen',
  SIM: 'SIM card',
  KEY: 'Key or access card',
  VEHICLE: 'Vehicle',
  OTHER: 'Something else',
};
export const EQUIPMENT_STATES: Record<Schemas['EquipmentState'], [name: string, tone: Tone]> = {
  FREE: ['Free', 'good'],
  GIVEN: ['In use', 'primary'],
  RETIRED: ['No longer used', 'neutral'],
};

/** What someone has from the company. They say themselves that it reached them. */
export function MyEquipment({ quiet }: { quiet?: boolean }) {
  const queries = useQueryClient();
  const mine = useQuery({ queryKey: ['equipment', 'mine'], queryFn: () => api<Schemas['MyEquipmentDto']>('/equipment/mine') });
  const confirm = useMutation({
    mutationFn: (loanId: string) => api(`/equipment/loans/${loanId}/confirm`, { method: 'POST' }),
    onSuccess: () => toast('Confirmed'),
    onError: (e) => toast(e.message),
    onSettled: () => queries.invalidateQueries({ queryKey: ['equipment'] }),
  });
  if (quiet && !mine.data?.total) return null;
  return (
    <Panel title="What you have">
      <QueryView query={mine} rows={2}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="What you have" className="divide-y divide-line">
              {items.map((e) => (
                <li key={e.loanId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{e.name}</p>
                    <p className="text-sm text-muted">
                      {[EQUIPMENT_KINDS[e.kind], `number ${e.tag}`, e.serial && `serial ${e.serial}`, `since ${formatDate(e.givenOn)}`].filter(Boolean).join(', ')}
                    </p>
                    {e.givenNote ? <p className="text-sm">{e.givenNote}</p> : null}
                  </div>
                  {e.confirmedAt ? (
                    <Badge tone="good">You confirmed it</Badge>
                  ) : (
                    <Button size="sm" busy={confirm.isPending && confirm.variables === e.loanId} aria-label={`I have ${e.name}, number ${e.tag}`} onClick={() => confirm.mutate(e.loanId)}>
                      I have it
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="You have nothing from the company.">Laptops, phones and keys appear here once they are given to you.</EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}
