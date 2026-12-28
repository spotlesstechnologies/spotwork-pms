'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthCard } from '@/shared/account/auth-card';
import { newPassword } from '@/shared/account/security';
import { api, type Schemas } from '@/shared/lib/api';
import { Field, FormError, Input } from '@/shared/ui/form';
import { Button, buttonStyles } from '@/shared/ui/primitives';

const schema = z
  .object({ password: newPassword, repeat: z.string() })
  .refine((v) => v.password === v.repeat, { path: ['repeat'], message: 'The two passwords do not match.' });

/** The one-time token is in the fragment, so it is never sent to a web server or logged. */
const useFragment = () =>
  useSyncExternalStore(
    (notify) => {
      window.addEventListener('hashchange', notify);
      return () => window.removeEventListener('hashchange', notify);
    },
    () => window.location.hash.slice(1),
    () => null,
  );

export function ChoosePassword({ purpose }: { purpose: 'invite' | 'reset' }) {
  const token = useFragment();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { password: '', repeat: '' } });
  const invitation = useQuery({
    queryKey: ['invitation', token],
    queryFn: () =>
      api<Schemas['InvitationDto']>('/auth/invitations/lookup', { method: 'POST', body: { token }, anonymous: true }),
    enabled: purpose === 'invite' && Boolean(token) && !done,
    retry: false,
    staleTime: Infinity,
  });

  if (done) {
    return (
      <AuthCard title={purpose === 'invite' ? 'Your account is ready' : 'Your password is changed'}>
        <Link href="/sign-in" className={buttonStyles()}>
          Sign in
        </Link>
      </AuthCard>
    );
  }
  if (token === '' || invitation.isError) {
    return (
      <AuthCard
        title="This link does not work"
        description={
          purpose === 'invite'
            ? 'It has expired or was already used. Ask your manager or HR to send a new invitation.'
            : 'It has expired or was already used. Without email, ask HR or your administrator for a new one.'
        }
      >
        <Link href={purpose === 'invite' ? '/sign-in' : '/forgot-password'} className="font-medium text-primary underline">
          {purpose === 'invite' ? 'Go to sign in' : 'Ask for a new link'}
        </Link>
      </AuthCard>
    );
  }

  const submit = form.handleSubmit(async ({ password }) => {
    setError(null);
    try {
      const path = purpose === 'invite' ? '/auth/invitations/accept' : '/auth/password/reset';
      await api(path, { method: 'POST', body: { token, password }, anonymous: true });
      window.history.replaceState(null, '', window.location.pathname);
      setDone(true);
    } catch (e) {
      setError(e);
    }
  });
  const { errors, isSubmitting } = form.formState;
  return (
    <AuthCard
      title={purpose === 'invite' ? `Welcome${invitation.data?.firstName ? `, ${invitation.data.firstName}` : ''}` : 'Choose a new password'}
      description={
        purpose === 'invite' ? `Choose a password to set up ${invitation.data?.email ?? 'your account'}.` : undefined
      }
    >
      <form className="grid gap-4" noValidate onSubmit={(e) => void submit(e)}>
        <FormError error={error} />
        <Field label="New password" hint="At least 12 characters. Several unrelated words work well." error={errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('password')} />
        </Field>
        <Field label="Repeat the password" error={errors.repeat?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('repeat')} />
        </Field>
        <Button type="submit" busy={isSubmitting}>
          Save password
        </Button>
      </form>
    </AuthCard>
  );
}
