'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { ApiError, type ClientApp, configureApi } from '../lib/api';
import { applyTheme, usePreferences } from '../lib/preferences';
import { Toaster } from '../ui/toast';

export function Providers({ apiUrl, client, children }: { apiUrl: string; client: ClientApp; children: ReactNode }) {
  const [queries] = useState(() => {
    const created = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 15_000,
          // Retry an unreachable or failing server, never a refusal.
          retry: (count, error) => count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
        },
      },
    });
    configureApi({ apiUrl, client, onSessionEnd: () => created.setQueryData(['me'], null) });
    return created;
  });

  useEffect(() => {
    void usePreferences.persist.rehydrate();
    const media = matchMedia('(prefers-color-scheme: dark)');
    const update = () => applyTheme(usePreferences.getState().theme);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  return (
    <QueryClientProvider client={queries}>
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
