import type { Metadata } from 'next';
import { Risks } from '@/features/work';

export const metadata: Metadata = { title: 'Risks' };

const LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { level } = await searchParams;
  return <Risks level={LEVELS.find((l) => l === level)} />;
}
