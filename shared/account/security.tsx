'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, type Schemas } from '../lib/api';
import { describeDevice, formatDateTime, label } from '../lib/format';
import { QueryView } from '../ui/data';
import { ConfirmButton } from '../ui/dialog';
import { Field, FormError, Input } from '../ui/form';
import { Badge, Button, Panel } from '../ui/primitives';
import { toast } from '../ui/toast';

export const newPassword = z.string().min(12, 'Use at least 12 characters.').max(128, 'Use at most 128 characters.');

export function SecuritySettings() {
  return (
    <div className="grid gap-6">
      <PasswordPanel />
      <SessionsPanel />
    </div>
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
