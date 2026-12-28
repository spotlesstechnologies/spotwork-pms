'use client';

import { Copy } from 'lucide-react';
import { Field, Input } from './form';
import { Button } from './primitives';
import { toast } from './toast';

/** Something to be taken elsewhere, such as an address or a secret. */
export function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-end gap-2">
      <Field label={label} className="min-w-0 grow">
        <Input readOnly value={value} className="font-mono text-sm" onFocus={(e) => e.target.select()} />
      </Field>
      <Button
        variant="secondary"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={() => void navigator.clipboard.writeText(value).then(() => toast('Copied'), () => toast('Your browser did not allow it. Select the text and copy it.'))}
      >
        <Copy aria-hidden /> Copy
      </Button>
    </div>
  );
}
