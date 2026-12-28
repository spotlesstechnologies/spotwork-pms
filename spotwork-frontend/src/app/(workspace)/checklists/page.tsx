import type { Metadata } from 'next';
import { PageHeader } from '@/shared/ui/primitives';
import { MySteps } from '@/shared/work/staff-checklists';

export const metadata: Metadata = { title: 'Joining and leaving' };

export default function Page() {
  return (
    <>
      <PageHeader title="Joining and leaving" description="What to do when you or a colleague starts here, or leaves." />
      <MySteps />
    </>
  );
}
