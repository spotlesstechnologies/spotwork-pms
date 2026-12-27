import type { Metadata } from 'next';
import { Employees } from '@/features/employees';

export const metadata: Metadata = { title: 'Employees' };

export default function Page() {
  return <Employees />;
}
