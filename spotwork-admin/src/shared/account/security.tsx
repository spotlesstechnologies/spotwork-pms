'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, type Schemas } from '../lib/api';
import { describeDevice, formatDateTime, label } from '../lib/format';
import { useMe } from '../lib/session';
import { QueryView } from '../ui/data';
import { ConfirmButton, Dialog, DialogActions } from '../ui/dialog';
import { Field, FormError, Input } from '../ui/form';
import { Badge, Button, Notice, Panel } from '../ui/primitives';
import { toast } from '../ui/toast';

export const newPassword = z.string().min(12, 'Use at least 12 characters.').max(128, 'Use at most 128 characters.');

export function SecuritySettings() {
  return (
    <div className="grid gap-6">
      <MfaPanel />
      <PasswordPanel />
      <SessionsPanel />
    </div>
  );
}

function MfaPanel() {
  const { mfaEnabled } = useMe();
  return (
    <Panel
      title="Multi-factor authentication"
      actions={<Badge tone={mfaEnabled ? 'good' : 'warn'}>{mfaEnabled ? 'On' : 'Off'}</Badge>}
    >
      <div className="grid justify-items-start gap-4 p-5">
        {mfaEnabled ? (
          <>
            <p>SpotWork asks for a code from your authenticator app each time you sign in.</p>
            <DisableMfa />
          </>
        ) : (
          <>
            <p>Protect your account with a code from an authenticator app such as Microsoft or Google Authenticator.</p>
            <MfaSetup />
          </>
        )}
      </div>
    </Panel>
  );
}

/** Password, then QR code, then recovery codes. Used in settings and as the portal's gate. */
export function MfaSetup({ onDone }: { onDone?: () => void }) {
  const queries = useQueryClient();
  const [setup, setSetup] = useState<Schemas['MfaSetupDto'] | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const password = useForm({ defaultValues: { password: '' } });
  const confirm = useForm({ defaultValues: { code: '' } });

  const start = password.handleSubmit(async (body) => {
    setError(null);
    try {
      setSetup(await api<Schemas['MfaSetupDto']>('/auth/mfa/setup', { method: 'POST', body }));
    } catch (e) {
      setError(e);
    }
  });
  const enable = confirm.handleSubmit(async ({ code }) => {
    setError(null);
    try {
      const body = { code: code.trim() };
      setCodes((await api<Schemas['RecoveryCodesDto']>('/auth/mfa/enable', { method: 'POST', body })).recoveryCodes);
    } catch (e) {
      setError(e);
    }
  });

  if (codes) {
    return (
      <div className="grid w-full gap-4">
        <p>
          <strong>Save these recovery codes now.</strong> Each works once if you lose your authenticator. They will not be shown
          again.
        </p>
        <ul className="grid gap-x-8 gap-y-1 rounded-md bg-sunken p-4 font-mono text-sm sm:grid-cols-2" aria-label="Recovery codes">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              void queries.invalidateQueries();
              onDone?.();
            }}
          >
            I have saved them
          </Button>
          <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(codes.join('\n')).then(() => toast('Recovery codes copied'))}>
            Copy codes
          </Button>
        </div>
      </div>
    );
  }
  if (setup) {
    return (
      <form className="grid w-full gap-4" onSubmit={(e) => void enable(e)}>
        <p>Scan this with your authenticator app, then enter the code it shows.</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made by the API */}
        <img src={setup.qrCode} width={208} height={208} alt="QR code for your authenticator app" className="rounded-md bg-white" />
        <p className="text-sm text-muted">
          Cannot scan it? Enter this key: <code className="font-mono break-all text-ink">{setup.secret}</code>
        </p>
        <FormError error={error} />
        <Field label="Six-digit code" className="max-w-xs">
          <Input inputMode="numeric" autoComplete="one-time-code" required pattern="\s*\d{6}\s*" title="Six digits" {...confirm.register('code')} />
        </Field>
        <Button type="submit" className="justify-self-start" busy={confirm.formState.isSubmitting}>
          Turn on
        </Button>
      </form>
    );
  }
  return (
    <form className="grid w-full max-w-xs gap-4" onSubmit={(e) => void start(e)}>
      <FormError error={error} />
      <Field label="Confirm your password">
        <Input type="password" autoComplete="current-password" required {...password.register('password')} />
      </Field>
      <Button type="submit" className="justify-self-start" busy={password.formState.isSubmitting}>
        Set up
      </Button>
    </form>
  );
}

function DisableMfa() {
  const queries = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const form = useForm({ defaultValues: { password: '', code: '' } });
  const submit = form.handleSubmit(async (body) => {
    setError(null);
    try {
      await api('/auth/mfa/disable', { method: 'POST', body });
      setOpen(false);
      toast('Multi-factor authentication is off');
      await queries.invalidateQueries({ queryKey: ['me'] });
    } catch (e) {
      setError(e);
    }
  });
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Turn off
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title="Turn off multi-factor authentication?" description="Your account will be protected by your password alone.">
        <form className="grid gap-4" onSubmit={(e) => void submit(e)}>
          <FormError error={error} />
          <Field label="Password">
            <Input type="password" autoComplete="current-password" required {...form.register('password')} />
          </Field>
          <Field label="Authenticator or recovery code">
            <Input autoComplete="one-time-code" required minLength={6} {...form.register('code')} />
          </Field>
          <DialogActions>
            <Button type="submit" variant="danger" busy={form.formState.isSubmitting}>
              Turn off
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}

function PasswordPanel() {
  const [error, setError] = useState<unknown>(null);
  const form = useForm({
    resolver: zodResolver(z.object({ currentPassword: z.string().min(1, 'Enter your current password.'), newPassword })),
    defaultValues: { currentPassword: '', newPassword: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const submit = form.handleSubmit(async (body) => {
    setError(null);
    try {
      await api('/auth/password/change', { method: 'POST', body });
      form.reset();
      toast('Password changed. Your other devices were signed out.');
    } catch (e) {
      setError(e);
    }
  });
  return (
    <Panel title="Password">
      <form className="grid max-w-md gap-4 p-5" noValidate onSubmit={(e) => void submit(e)}>
        <FormError error={error} />
        <Field label="Current password" error={errors.currentPassword?.message}>
          <Input type="password" autoComplete="current-password" {...form.register('currentPassword')} />
        </Field>
        <Field label="New password" hint="At least 12 characters. Several unrelated words work well." error={errors.newPassword?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('newPassword')} />
        </Field>
        <Button type="submit" className="justify-self-start" busy={isSubmitting}>
          Change password
        </Button>
      </form>
    </Panel>
  );
}

function SessionsPanel() {
  const queries = useQueryClient();
  const sessions = useQuery({ queryKey: ['my-sessions'], queryFn: () => api<Schemas['SessionDto'][]>('/auth/sessions') });
  return (
    <Panel title="Where you are signed in">
      <QueryView query={sessions} rows={2}>
        {(rows) => (
          <ul className="divide-y divide-line">
            {rows.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div>
                  <p className="font-medium">
                    {describeDevice(s.userAgent)} <span className="font-normal text-muted">({label(s.client)})</span>
                  </p>
                  <p className="text-sm text-muted">
                    {s.ip ?? 'Unknown address'}, last active {formatDateTime(s.rotatedAt)}
                  </p>
                </div>
                {s.current ? (
                  <Badge tone="good">This device</Badge>
                ) : (
                  <ConfirmButton
                    trigger="Sign out"
                    label={`Sign out ${describeDevice(s.userAgent)}`}
                    title="Sign out this device?"
                    description="It will need your password to sign in again."
                    confirm="Sign out"
                    onConfirm={async () => {
                      await api(`/auth/sessions/${s.id}`, { method: 'DELETE' });
                      await queries.invalidateQueries({ queryKey: ['my-sessions'] });
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </Panel>
  );
}

/** Shown on every page while the person's role gives access that MFA would unlock. */
export function MfaReminder({ href }: { href: string }) {
  const me = useMe();
  if (!me.mfaSetupRequired) return null;
  return (
    <div className="mb-6">
      <Notice tone="warn">
        Some of your access is locked until you{' '}
        <a href={href} className="font-semibold underline">
          set up multi-factor authentication
        </a>
        .
      </Notice>
    </div>
  );
}
