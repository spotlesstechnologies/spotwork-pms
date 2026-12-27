import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';

export const buttonStyles = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-on-primary hover:bg-primary-hover',
        secondary: 'border border-control bg-surface text-ink hover:bg-sunken',
        ghost: 'text-ink hover:bg-sunken',
        danger: 'bg-bad text-surface hover:opacity-90',
      },
      size: { md: 'h-10 px-4', sm: 'h-8 px-3 text-sm', icon: 'size-10' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export function Button({
  className,
  variant,
  size,
  busy,
  disabled,
  type = 'button',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonStyles> & { busy?: boolean }) {
  return (
    <button
      type={type}
      className={cn(buttonStyles({ variant, size }), className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    />
  );
}

const TONES = {
  neutral: 'bg-sunken text-ink',
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  primary: 'bg-primary-soft text-primary dark:text-ink',
  violet: 'bg-violet-soft text-violet',
};
export type Tone = keyof typeof TONES;

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold whitespace-nowrap', TONES[tone])}>
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: 'good',
  INVITED: 'warn',
  SUSPENDED: 'bad',
  ON_TRACK: 'good',
  AT_RISK: 'warn',
  OFF_TRACK: 'bad',
  SUBMITTED: 'primary',
  CHANGES_REQUESTED: 'warn',
  APPROVED: 'good',
};
export const statusTone = (status: string): Tone => STATUS_TONE[status] ?? 'neutral';

/** The coloured spot that identifies an organisation everywhere. Always beside its name. */
export function Spot({ colour, className }: { colour: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2.5 shrink-0 rounded-full ring-1 ring-ink/15', className)}
      style={{ backgroundColor: colour }}
    />
  );
}

export function OrgName({ org }: { org: { name: string; colour: string } }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Spot colour={org.colour} />
      {org.name}
    </span>
  );
}

export function Avatar({ person, className }: { person: { firstName: string; lastName: string }; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary dark:text-ink',
        className,
      )}
    >
      {person.firstName.charAt(0)}
      {person.lastName.charAt(0)}
    </span>
  );
}

export function Logo({ suffix, tagline }: { suffix?: string; tagline?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 28 28" className="size-7 shrink-0" aria-hidden>
        <circle cx="12" cy="15" r="9.5" fill="none" stroke="currentColor" strokeWidth="3.5" />
        <circle cx="21" cy="7" r="5.5" fill="var(--spot)" />
      </svg>
      <span className="grid gap-1 whitespace-nowrap">
        <span className="text-lg leading-none font-bold tracking-tight">
          SpotWork{suffix ? <span className="font-medium opacity-80"> {suffix}</span> : null}
        </span>
        {tagline ? <span className="text-xs leading-none opacity-80">{tagline}</span> : null}
      </span>
    </span>
  );
}

export function Panel({ title, note, actions, children, className }: {
  title?: string;
  /** Said more quietly after the title. */
  note?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('min-w-0 rounded-lg border border-line bg-surface shadow-card', className)}>
      {title ? (
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-2.5">
          <h2 className="font-semibold">
            {title}
            {note ? <span className="ml-2 text-sm font-normal text-muted">{note}</span> : null}
          </h2>
          {actions}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 max-w-prose text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Notice({ tone = 'primary', children, role }: { tone?: Tone; children: ReactNode; role?: 'alert' | 'status' }) {
  return (
    <div role={role} className={cn('rounded-md px-4 py-3 text-sm', TONES[tone])}>
      {children}
    </div>
  );
}

export function Facts({ items }: { items: [term: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
      {items.map(([term, value]) => (
        <div key={term} className="min-w-0">
          <dt className="text-sm text-muted">{term}</dt>
          <dd className="mt-0.5 break-words">{value ?? 'Not set'}</dd>
        </div>
      ))}
    </dl>
  );
}
