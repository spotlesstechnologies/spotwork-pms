import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { SignIn } from '@/shared/account/sign-in';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <Suspense>
      <SignIn
        title="Sign in to your workspace"
        footer={
          <Link href="/forgot-password" className="mt-5 inline-block font-medium text-primary underline">
            Forgot your password?
          </Link>
        }
      />
    </Suspense>
  );
}
