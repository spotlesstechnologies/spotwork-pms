'use client';

import type { ReactNode } from 'react';
import type { Schemas } from '../lib/api';
import { formatDateTime, fullName } from '../lib/format';
import { useMe } from '../lib/session';
import { addFiles, clearUploads, useUploadsOf } from '../lib/uploads';
import { Attachments, DropArea, FileButton, Uploads } from '../ui/files';
import { Field, Textarea } from '../ui/form';
import { FormDialog, type FormValues } from '../ui/form-dialog';
import { Badge } from '../ui/primitives';

/** What was written in a case, oldest first. `inHr` also says who reads each entry. */
export function CaseEntries({ entries, aboutId, inHr }: { entries: Schemas['HrCaseEntryDto'][]; aboutId?: string; inHr?: boolean }) {
  const me = useMe().id;
  return (
    <ol aria-label="What was written" className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id} className="px-5 py-4">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold">{e.author ? (e.author.id === me ? 'You' : fullName(e.author)) : 'Someone who left'}</span>
            <span className="text-muted">{formatDateTime(e.createdAt)}</span>
            {inHr ? e.shared ? <Badge tone="primary">Shared with them</Badge> : e.author?.id === aboutId ? <Badge>From them</Badge> : <Badge tone="warn">HR only</Badge> : null}
          </p>
          <p className="mt-1.5 max-w-3xl break-words whitespace-pre-wrap">{e.text}</p>
          <Attachments files={e.files} />
        </li>
      ))}
    </ol>
  );
}

/** A dialog that writes to a case, with files. */
export function CaseWriter({ name, trigger, title, description, submit, onSend, children, label = 'What happened?', variant = 'primary' }: {
  /** Keeps the files of one dialog apart from those of another. */
  name: string;
  trigger: ReactNode;
  title: string;
  description?: string;
  submit: string;
  onSend: (values: FormValues, fileIds: string[], data: FormData) => Promise<unknown>;
  children?: ReactNode;
  label?: string;
  variant?: 'primary' | 'secondary';
}) {
  const files = `hr:${name}`;
  const { ready, busy, items } = useUploadsOf(files);
  const take = (chosen: File[]) => void addFiles(files, chosen, { most: 10 });
  return (
    <FormDialog
      trigger={trigger}
      variant={variant}
      title={title}
      description={description}
      submit={submit}
      onSubmit={async (v, data) => {
        if (busy) throw new Error('Wait until the files have been sent.');
        await onSend(v, ready.map((f) => f.id), data);
        clearUploads(files, ready);
      }}
    >
      {children}
      <Field label={label}>
        <Textarea name="text" required rows={6} maxLength={10_000} />
      </Field>
      <DropArea onFiles={take} className="grid justify-items-start gap-2">
        <FileButton label="Add files" onFiles={take} disabled={items.length >= 10} />
        <Uploads name={files} className="w-full" />
      </DropArea>
    </FormDialog>
  );
}
