import type { Metadata } from 'next';
import { PageHeader } from '@/shared/ui/primitives';
import { MyEquipment } from '@/shared/work/equipment';

export const metadata: Metadata = { title: 'My equipment' };

export default function Page() {
  return (
    <>
      <PageHeader title="My equipment" description="What the company gave you to work with. Tell whoever looks after it when something is wrong or missing." />
      <MyEquipment />
    </>
  );
}
