import type { Metadata } from 'next';
import { EquipmentList } from '@/features/equipment';

export const metadata: Metadata = { title: 'Equipment' };

export default function Page() {
  return <EquipmentList />;
}
