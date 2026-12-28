import type { Metadata } from 'next';
import { StaffChecklists } from '@/features/staff-checklists';
import { CHECKLIST_VIEWS } from '@/features/staff-checklist-views';

export const metadata: Metadata = { title: 'Joining and leaving' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <StaffChecklists view={CHECKLIST_VIEWS.find((v) => v === view) ?? 'open'} />;
}
