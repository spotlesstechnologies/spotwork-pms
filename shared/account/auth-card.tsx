import type { ReactNode } from 'react';
import { Logo } from '../ui/primitives';

export function AuthCard({ title, description, suffix, children }: {
  title: string;
  description?: ReactNode;
  suffix?: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Logo suffix={suffix} />
      <h1 className="mt-10 text-2xl font-bold tracking-tight">{title}</h1>
      {description ? <p className="mt-1.5 text-muted">{description}</p> : null}
      <div className="mt-6">{children}</div>
    </main>
  );
}
