import { cn } from '../lib/cn';

/** A number at the end of an entry in the navigation. */
export function NavCount({ n, of, collapsed }: { n: number; of: string; collapsed: boolean }) {
  if (!n) return null;
  return (
    <span className={cn('ml-auto rounded-full bg-nav-badge px-2 text-xs leading-5 font-semibold text-nav-badge-ink', collapsed && 'lg:absolute lg:top-0 lg:right-0 lg:px-1.5 lg:leading-4')}>
      {n > 99 ? '99+' : n}
      <span className="sr-only"> {of}</span>
    </span>
  );
}
