'use client';

import { SecuritySettings } from '@/shared/account/security';
import { type Theme, usePreferences } from '@/shared/lib/preferences';
import { Button, Notice, PageHeader, Panel } from '@/shared/ui/primitives';

const THEMES: [Theme, string][] = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Match device']];

export function Settings() {
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  return (
    <>
      <PageHeader title="Settings" description="How the portal looks, and your own account." />
      <div className="grid max-w-3xl grid-cols-1 gap-6">
        <Panel title="Appearance">
          <div role="group" aria-label="Appearance" className="flex flex-wrap gap-2 p-5">
            {THEMES.map(([value, name]) => (
              <Button key={value} variant="secondary" aria-pressed={theme === value} className="aria-pressed:border-primary aria-pressed:bg-primary-soft" onClick={() => setTheme(value)}>
                {name}
              </Button>
            ))}
          </div>
        </Panel>
        <SecuritySettings />
        <div id="notifications" className="scroll-mt-20">
          <Notice>Choose what you are notified about in the workspace, under Settings. The same choices apply here.</Notice>
        </div>
      </div>
    </>
  );
}
