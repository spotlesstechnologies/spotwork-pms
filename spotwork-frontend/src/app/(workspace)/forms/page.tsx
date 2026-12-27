import type { Metadata } from 'next';
import { FORM_VIEWS } from '@/features/form-logic';
import { Forms } from '@/features/forms';

export const metadata: Metadata = { title: 'Forms and surveys' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <Forms view={FORM_VIEWS.find((v) => v === view) ?? 'to_answer'} />;
}
