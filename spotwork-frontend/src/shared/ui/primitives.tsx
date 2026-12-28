import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import { cn } from '../lib/cn';

export const buttonStyles = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-semibold whitespace-nowrap transition-colors disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-on-primary hover:bg-primary-hover',
        secondary: 'border border-control bg-surface text-ink hover:border-primary hover:bg-sunken',
        ghost: 'text-ink hover:bg-sunken',
        gold: 'bg-gold text-on-gold hover:bg-gold-hover',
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
    <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0', TONES[tone])}>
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

const TINTS = [
  'bg-primary-soft text-primary dark:text-ink',
  'bg-violet-soft text-violet',
  'bg-good-soft text-good',
  'bg-warn-soft text-warn',
  'bg-bad-soft text-bad',
];
/** The same for the same words, on every page. */
export const pick = <T,>(from: readonly T[], words: string): T => from[[...words].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 9973, 7) % from.length]!;

export function Avatar({ person, tinted, className }: {
  person: { firstName: string; lastName: string };
  /** A colour of their own, where several people are shown together. */
  tinted?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold',
        tinted ? pick(TINTS, `${person.firstName} ${person.lastName}`) : TINTS[0],
        className,
      )}
    >
      {person.firstName.charAt(0)}
      {person.lastName.charAt(0)}
    </span>
  );
}

export function Logo({ name = 'SpotWork', suffix, tagline }: { name?: string; suffix?: string; tagline?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 42 42" className="size-10 shrink-0 rounded-xl" aria-hidden>
        <defs>
          <linearGradient id="spotwork-mark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="[stop-color:var(--mark-from)]" />
            <stop offset="0.6" className="[stop-color:var(--mark-via)]" />
            <stop offset="1" className="[stop-color:var(--mark-to)]" />
          </linearGradient>
        </defs>
        <rect width="42" height="42" rx="12" fill="url(#spotwork-mark)" />
        <path d="M29 13.5c-2-2.300-5-3.500-8-3.500-4.600 0-7.500 2.200-7.500 5.500 0 6.800 13 4 13 9.800 0 3-3 5-7 5-3.300 0-6.200-1.200-8.200-3.500" fill="none" className="stroke-(--mark-ink)" strokeWidth="4.800" strokeLinecap="round" transform="skewX(-8) translate(2.500 1)" />
      </svg>
      <span className="grid gap-1 whitespace-nowrap">
        <span className="text-xl leading-none font-bold tracking-tight">
          {name}{suffix ? <span className="font-medium opacity-80"> {suffix}</span> : null}
        </span>
        {tagline ? <span className="text-xs leading-none opacity-80">{tagline}</span> : null}
      </span>
    </span>
  );
}

export function Panel({ title, icon: Icon, note, actions, children, className }: {
  title?: string;
  icon?: ComponentType<{ className?: string }>;
  /** Said more quietly after the title. */
  note?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('min-w-0 rounded-lg border border-line bg-surface shadow-card', className)}>
      {title ? (
        <header className="flex min-h-13 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-line px-4 py-2.5">
          <h2 className="text-base font-semibold tracking-tight">
            {Icon ? <Icon aria-hidden className="mr-2 inline size-4.5 align-[-0.2em] text-muted" /> : null}
            {title}
            {note ? <span className="ml-2 text-sm font-normal text-muted">{note}</span> : null}
          </h2>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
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
