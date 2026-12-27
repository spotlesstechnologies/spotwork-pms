'use client';

import { type FormEvent, type ReactNode, useState } from 'react';
import { Dialog, DialogActions } from './dialog';
import { FormError } from './form';
import { Button } from './primitives';

export type FormValues = Record<string, string>;

/**
 * A form in a dialog. Uses the browser's own validation, and shows what the API
 * says when it refuses. Stays open until the action succeeds.
 */
export function FormDialog({ trigger, title, description, submit, onSubmit, children, variant = 'secondary', label, open: controlled, onOpenChange }: {
  /** The button that opens it. Leave out when `open` is given. */
  trigger?: ReactNode;
  title: string;
  description?: string;
  submit: string;
  /** `data` also carries fields with several values, such as a list of checkboxes. */
  onSubmit: (values: FormValues, data: FormData) => Promise<unknown> | void;
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost';
  label?: string;
  /** For a dialog opened from somewhere else. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries([...data].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : '']));
    setBusy(true);
    setError(null);
    try {
      await onSubmit(values, data);
      setOpen(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {controlled === undefined ? (
        <Button size={variant === 'primary' ? 'md' : 'sm'} variant={variant} aria-label={label} onClick={() => { setError(null); setOpen(true); }}>
          {trigger}
        </Button>
      ) : null}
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

/** Drops empty optional values, which the API treats as "not given". */
export const given = (values: FormValues) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
