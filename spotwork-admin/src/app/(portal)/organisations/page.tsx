import type { Metadata } from 'next';
import { Organisations } from '@/features/organisations';

export const metadata: Metadata = { title: 'Organisations' };

export default function Page() {
  return <Organisations />;
}
