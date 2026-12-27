'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, BellRing } from 'lucide-react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { formatDateTime } from '@/shared/lib/format';
import { menuItem } from '@/shared/shell/app-shell';
import { toast } from '@/shared/ui/toast';
import { useLive } from './live';

/** Do not disturb. Others see until when. */
export function useQuiet() {
  const queries = useQueryClient();
  const settings = useQuery({ queryKey: ['chat', 'settings'], queryFn: () => api<Schemas['ChatSettingsDto']>('/chat/settings/mine'), refetchInterval: 60_000 });
  const choose = async (minutes: number | null) => {
    try {
      queries.setQueryData(['chat', 'settings'], await api<Schemas['ChatSettingsDto']>('/chat/settings/mine', { method: 'PATCH', body: { quietMinutes: minutes } }));
      toast(minutes ? 'Colleagues can see that you do not want to be disturbed' : 'Do not disturb is off');
    } catch {
      toast('That could not be changed. Try again.');
    }
  };
  return { until: settings.data?.quietUntil, choose };
}

function useAvailability(): [name: string, colour: string] {
  const connected = useLive((s) => s.connected);
  const { until } = useQuiet();
  if (until) return ['Do not disturb', 'bg-(--work-pending)'];
  return connected ? ['Online', 'bg-(--work-completed)'] : ['Not connected', 'bg-[#94a3b8]'];
}

/** The mark on the person's own picture. */
export function Presence() {
  const [name, colour] = useAvailability();
  return (
    <span className={cn('absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-bar', colour)}>
      <span className="sr-only">{name}, </span>
    </span>
  );
}

export function PresenceMenu() {
  const [name, colour] = useAvailability();
  const { until, choose } = useQuiet();
  return (
    <>
      <p className="flex items-center gap-3 px-3 pb-2 text-sm">
        <span aria-hidden className={cn('size-2.5 rounded-full', colour)} />
        {until ? `Do not disturb until ${formatDateTime(until)}` : name}
      </p>
      <Menu.Separator className="mb-1.5 h-px bg-line" />
      {until ? (
        <Menu.Item className={menuItem} onSelect={() => void choose(null)}>
          <BellRing aria-hidden /> Turn off do not disturb
        </Menu.Item>
      ) : (
        <Menu.Item className={menuItem} onSelect={() => void choose(60)}>
          <BellOff aria-hidden /> Do not disturb for 1 hour
        </Menu.Item>
      )}
    </>
  );
}
