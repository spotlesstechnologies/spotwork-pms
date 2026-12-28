import type { Metadata } from 'next';
import { StaffChecklist } from '@/features/staff-checklist';

export const metadata: Metadata = { title: 'Checklist' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StaffChecklist id={(await params).id} />;
}
