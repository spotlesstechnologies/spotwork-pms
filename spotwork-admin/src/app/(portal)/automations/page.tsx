import type { Metadata } from 'next';
import { Automations } from '@/features/automations';

export const metadata: Metadata = { title: 'Automation Centre' };

export default function Page() {
  return <Automations />;
}
