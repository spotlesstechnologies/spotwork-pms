'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, ApiError, currentClient, type Schemas } from '../lib/api';
import { useSession, useSessionActions } from '../lib/session';
import { Field, FormError, Input } from '../ui/form';
import { Button } from '../ui/primitives';
import { AuthCard } from './auth-card';

/** Only paths on this site, so a crafted link cannot send someone elsewhere after sign-in. */
export function safeNext(next: string | null): string {
  if (!next) return '/';
  try {
    const url = new URL(next, 'https://spotwork.invalid');
    return url.origin === 'https://spotwork.invalid' && next.startsWith('/') ? url.pathname + url.search : '/';
  } catch {
    return '/';
  }
}

const credentials = z.object({
  email: z.email('Enter your work email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

export function SignIn({ title, suffix, footer }: { title: string; suffix?: string; footer?: ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const { begin } = useSessionActions();
  const [challenge, setChallenge] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const next = safeNext(params.get('next'));

  useEffect(() => {
    if (session.data) router.replace(next);
  }, [session.data, router, next]);

  const form = useForm({ resolver: zodResolver(credentials), defaultValues: { email: '', password: '' } });
  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const result = await api<Schemas['LoginResultDto']>('/auth/login', {
        method: 'POST',
        body: { ...values, client: currentClient() },
        anonymous: true,
      });
      if (result.challengeToken) setChallenge(result.challengeToken);
      else if (result.accessToken) await begin(result.accessToken);
    } catch (e) {
      setError(e);
    }
  });

  if (challenge) {
    return (
      <AuthCard suffix={suffix} title="Enter your code" description="Open your authenticator app, or use a recovery code.">
        <CodeStep
          challenge={challenge}
          onRestart={(reason) => {
            setChallenge(null);
            setError(reason);
          }}
        />
      </AuthCard>
    );
  }
  const { errors, isSubmitting } = form.formState;
  return (
    <AuthCard suffix={suffix} title={title}>
      <form className="grid gap-4" noValidate onSubmit={(e) => void submit(e)}>
        <FormError error={error} />
        <Field label="Work email" error={errors.email?.message}>
          <Input type="email" autoComplete="username" autoFocus {...form.register('email')} />
        </Field>
        <Field label="Password" error={errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...form.register('password')} />
        </Field>
        <Button type="submit" busy={isSubmitting}>
          Sign in
        </Button>
      </form>
      {footer}
    </AuthCard>
  );
}

function CodeStep({ challenge, onRestart }: { challenge: string; onRestart: (reason?: unknown) => void }) {
  const { begin } = useSessionActions();
  const [error, setError] = useState<unknown>(null);
  const form = useForm({ defaultValues: { code: '' } });
  const submit = form.handleSubmit(async ({ code }) => {
    setError(null);
    try {
      const result = await api<Schemas['AccessTokenDto']>('/auth/mfa/verify', {
        method: 'POST',
        body: { challengeToken: challenge, code: code.trim() },
        anonymous: true,
      });
      await begin(result.accessToken);
    } catch (e) {
      if (e instanceof ApiError && e.code !== 'INVALID_CODE' && e.status === 401) onRestart(e);
      else setError(e);
    }
  });
  return (
    <form className="grid gap-4" onSubmit={(e) => void submit(e)}>
      <FormError error={error} />
      <Field label="Code">
        <Input autoComplete="one-time-code" autoFocus required minLength={6} maxLength={24} {...form.register('code')} />
      </Field>
      <Button type="submit" busy={form.formState.isSubmitting}>
        Continue
      </Button>
      <Button variant="ghost" onClick={() => onRestart()}>
        Use a different account
      </Button>
    </form>
  );
}
