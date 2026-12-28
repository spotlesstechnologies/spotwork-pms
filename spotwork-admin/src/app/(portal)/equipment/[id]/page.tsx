import type { Metadata } from 'next';
import { EquipmentItem } from '@/features/equipment';

export const metadata: Metadata = { title: 'Equipment' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EquipmentItem id={(await params).id} />;
}
