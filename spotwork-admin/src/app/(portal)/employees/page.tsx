import type { Metadata } from 'next';
import { Employees, EmployeesChart } from '@/features/employees';

export const metadata: Metadata = { title: 'Employees' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (await searchParams).view === 'chart' ? <EmployeesChart /> : <Employees />;
}
