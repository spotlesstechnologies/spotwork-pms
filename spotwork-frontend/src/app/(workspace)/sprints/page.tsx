import type { Metadata } from 'next';
import { AllSprints } from '@/features/all-sprints';

export const metadata: Metadata = { title: 'Sprints' };

export default function Page() {
  return <AllSprints />;
}
