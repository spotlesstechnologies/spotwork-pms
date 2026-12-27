import type { Metadata } from 'next';
import { System } from '@/features/system';

export const metadata: Metadata = { title: 'System health' };

export default function Page() {
  return <System />;
}
