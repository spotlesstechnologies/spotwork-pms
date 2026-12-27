import type { Metadata } from 'next';
import { Departments } from '@/features/departments';

export const metadata: Metadata = { title: 'Departments' };

export default function Page() {
  return <Departments />;
}
