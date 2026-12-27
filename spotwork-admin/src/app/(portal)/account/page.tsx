import type { Metadata } from 'next';
import { SecuritySettings } from '@/shared/account/security';
import { PageHeader } from '@/shared/ui/primitives';

export const metadata: Metadata = { title: 'My account' };

export default function Page() {
  return (
    <>
      <PageHeader title="My account" />
      <div className="max-w-3xl">
        <SecuritySettings />
      </div>
    </>
  );
}
