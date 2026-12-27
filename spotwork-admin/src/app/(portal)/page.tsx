'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useCan } from '@/shared/lib/session';
import { Loading } from '@/shared/ui/data';

/** The executive overview for those who may see it; otherwise the staff list. */
export default function Page() {
  const router = useRouter();
  const target = useCan()('executive.view') ? '/overview' : '/employees';
  useEffect(() => router.replace(target), [router, target]);
  return <Loading />;
}
