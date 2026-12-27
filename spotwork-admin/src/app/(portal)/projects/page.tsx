import type { Metadata } from 'next';
import { Projects } from '@/features/work';

export const metadata: Metadata = { title: 'Projects' };

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]) => allowed.find((a) => a === value);

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { state, health, view } = await searchParams;
  return (
    <Projects
      state={oneOf(state, ['OPEN', 'CLOSED', 'ARCHIVED'] as const)}
      health={oneOf(health, ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'] as const)}
      timeline={view === 'timeline'}
    />
  );
}
