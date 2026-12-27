'use client';

import { type FormEvent, type ReactNode, useState } from 'react';
import { Dialog, DialogActions } from '@/shared/ui/dialog';
import { FormError } from '@/shared/ui/form';
import { Button } from '@/shared/ui/primitives';

export type FormValues = Record<string, string>;

/**
 * A form in a dialog. Uses the browser's own validation, and shows what the API
 * says when it refuses. Stays open until the action succeeds.
 */
export function FormDialog({ trigger, title, description, submit, onSubmit, children, variant = 'secondary', label }: {
  trigger: ReactNode;
  title: string;
  description?: string;
  submit: string;
  onSubmit: (values: FormValues) => Promise<unknown>;
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost';
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : '']));
    setBusy(true);
    setError(null);
    try {
      await onSubmit(values);
      setOpen(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button size={variant === 'primary' ? 'md' : 'sm'} variant={variant} aria-label={label} onClick={() => { setError(null); setOpen(true); }}>
        {trigger}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={title} description={description}>
        <form className="grid gap-4" onSubmit={(e) => void handle(e)}>
          <FormError error={error} />
          {children}
          <DialogActions>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              {submit}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
