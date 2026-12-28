'use client';

import { api, type Schemas } from '@/shared/lib/api';
import { companyToday } from '@/shared/lib/format';
import { saveFile } from '@/shared/lib/save-file';
import { Field, Input } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

export function MyData() {
  return (
    <Panel title="Your data">
      <div className="grid justify-items-start gap-3 p-5">
        <p className="text-muted">
          One file with what SpotWork keeps about you and what you wrote: your profile, leave, hours, reports, tasks, messages, notes and sign-ins. Files you uploaded are listed by name.
        </p>
        <FormDialog
          trigger="Download my data"
          title="Download my data"
          description="The file holds private things. Keep it somewhere safe, and not on a shared computer."
          submit="Download"
          onSubmit={async ({ password }) => {
            const data = await api<Schemas['MyDataDto']>('/auth/my-data', { method: 'POST', body: { password } });
            saveFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `SpotWork my data ${companyToday()}.json`);
            toast('Your data was downloaded');
          }}
        >
          <Field label="Your password">
            <Input name="password" type="password" autoComplete="current-password" required />
          </Field>
        </FormDialog>
      </div>
    </Panel>
  );
}
