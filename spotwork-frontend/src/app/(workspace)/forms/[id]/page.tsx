import type { Metadata } from 'next';
import { FormPage, type FormView } from '@/features/form-page';

export const metadata: Metadata = { title: 'Form' };
const VIEWS: FormView[] = ['answer', 'results', 'answers', 'edit'];

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, { view }] = await Promise.all([params, searchParams]);
  return <FormPage id={id} view={VIEWS.find((v) => v === view)} />;
}
