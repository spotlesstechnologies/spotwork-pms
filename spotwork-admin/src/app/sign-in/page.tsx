import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignIn } from '@/shared/account/sign-in';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <Suspense>
      <SignIn
        title="Sign in to administration"
        suffix="Admin"
        footer={<p className="mt-5 text-sm text-muted">Activity here is recorded. To reset your password, use the SpotWork workspace.</p>}
      />
    </Suspense>
  );
}
