import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import type { ClientApp } from '../lib/api';
import { THEME_SCRIPT } from '../lib/preferences';
import { Providers } from './providers';

/** Reading headers renders per request, so one built image serves every environment. */
export async function RootDocument({ client, children }: { client: ClientApp; children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" data-app={client.toLowerCase()} suppressHydrationWarning>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Providers apiUrl={process.env.API_URL ?? 'http://localhost:4000'} client={client}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
