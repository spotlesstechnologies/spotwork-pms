'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthCard } from '@/shared/account/auth-card';
import { api } from '@/shared/lib/api';
import { Field, FormError, Input } from '@/shared/ui/form';
import { Button } from '@/shared/ui/primitives';

const schema = z.object({ email: z.email('Enter your work email address.') });

export function ForgotPassword() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: '' } });
  const submit = form.handleSubmit(async (body) => {
    setError(null);
    try {
      await api('/auth/password/forgot', { method: 'POST', body, anonymous: true });
      setSentTo(body.email);
    } catch (e) {
      setError(e);
    }
  });
  const otherwise = <p className="mt-5 text-sm text-muted">No email? Ask HR or your administrator for a link. They can send it to you in another way.</p>;
  const back = (
    <Link href="/sign-in" className="mt-5 inline-block font-medium text-primary underline">
      Back to sign in
    </Link>
  );
  if (sentTo) {
    return (
      <AuthCard
        title="Check your email"
        description={`If ${sentTo} has an active account, a link to choose a new password is on its way. It works for 30 minutes.`}
      >
        {otherwise}
        {back}
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Reset your password" description="We will email you a link to choose a new one.">
      <form className="grid gap-4" noValidate onSubmit={(e) => void submit(e)}>
        <FormError error={error} />
        <Field label="Work email" error={form.formState.errors.email?.message}>
          <Input type="email" autoComplete="username" autoFocus {...form.register('email')} />
        </Field>
        <Button type="submit" busy={form.formState.isSubmitting}>
          Send link
        </Button>
      </form>
      {otherwise}
      {back}
    </AuthCard>
  );
}
