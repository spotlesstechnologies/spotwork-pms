'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api } from '@/shared/lib/api';
import { useMe } from '@/shared/lib/session';
import { Field, FormError, Input, Select } from '@/shared/ui/form';
import { Button, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

const schema = z.object({
  phone: z
    .string()
    .transform((v) => v.replace(/[\s()-]/g, ''))
    .refine((v) => v === '' || /^\+\d{8,15}$/.test(v), 'Start with + and the country code, for example +234 801 234 5678.'),
  timezone: z.string(),
});

export function ProfileSettings() {
  const me = useMe();
  const queries = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { phone: me.phone ?? '', timezone: me.timezone } });
  const submit = form.handleSubmit(async ({ phone, timezone }) => {
    setError(null);
    try {
      await api('/employees/me', { method: 'PATCH', body: { phone: phone || null, timezone } });
      await queries.invalidateQueries();
      toast('Profile saved');
    } catch (e) {
      setError(e);
    }
  });
  return (
    <Panel title="Profile">
      <form className="grid max-w-md gap-4 p-5" noValidate onSubmit={(e) => void submit(e)}>
        <p className="text-sm text-muted">HR manages your name, job title and position. You can change the details below.</p>
        <FormError error={error} />
        <Field label="Phone" error={form.formState.errors.phone?.message}>
          <Input type="tel" autoComplete="tel" placeholder="+234 801 234 5678" {...form.register('phone')} />
        </Field>
        <Field label="Time zone">
          <Select {...form.register('timezone')}>
            {[...new Set([me.timezone, ...Intl.supportedValuesOf('timeZone')])].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </Select>
        </Field>
        <Button type="submit" className="justify-self-start" busy={form.formState.isSubmitting}>
          Save profile
        </Button>
      </form>
    </Panel>
  );
}
