'use client';

import { type KeyboardEvent, type Ref, useId, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/shared/lib/cn';
import { fullName, plural } from '@/shared/lib/format';
import type { Schemas } from '@/shared/lib/api';
import { Textarea } from '@/shared/ui/form';
import { Avatar } from '@/shared/ui/primitives';
import { mentionAt, suggest } from './mention';

type Person = Schemas['PersonRefDto'];

/** A text box that offers names after an "@". Arrow keys choose, Enter or Tab accepts, Escape closes. */
export function MentionBox({ people, value, onChange, maxLength, onEnter, above, className, ref, ...props }: {
  people: Person[];
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  /** Given, Enter calls this and Shift with Enter starts a new line. */
  onEnter?: () => void;
  /** Opens the names upwards, for a box at the bottom of the screen. */
  above?: boolean;
  className?: string;
  ref?: Ref<HTMLTextAreaElement>;
  placeholder?: string;
  rows?: number;
  autoFocus?: boolean;
  required?: boolean;
  'aria-label'?: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => box.current!);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [chosen, setChosen] = useState(0);
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const at = mentionAt(value, caret);
  const options = at && at.start !== closedAt ? suggest(people, at.query) : [];
  const active = Math.min(chosen, options.length - 1);

  const accept = (person: Person) => {
    if (!at) return;
    const name = `@${fullName(person)} `;
    const end = at.start + name.length;
    // The text is written at once, so that a letter typed straight after lands behind the name.
    flushSync(() => {
      onChange(value.slice(0, at.start) + name + value.slice(caret));
      setCaret(end);
    });
    box.current?.focus();
    box.current?.setSelectionRange(end, end);
  };
  const keys = (event: KeyboardEvent) => {
    // Enter also confirms a word in languages that are typed in steps.
    if (event.nativeEvent.isComposing) return;
    if (!options.length || !at) {
      if (event.key !== 'Enter' || event.shiftKey || !onEnter) return;
      event.preventDefault();
      onEnter();
      return;
    }
    if (event.key === 'ArrowDown') setChosen((active + 1) % options.length);
    else if (event.key === 'ArrowUp') setChosen((active + options.length - 1) % options.length);
    else if (event.key === 'Enter' || event.key === 'Tab') accept(options[active]!);
    else if (event.key === 'Escape') setClosedAt(at.start);
    else return;
    event.preventDefault();
  };
  return (
    <div className="relative">
      <Textarea
        ref={box}
        required
        maxLength={maxLength}
        className={className}
        {...props}
        value={value}
        aria-autocomplete="list"
        aria-controls={options.length ? listId : undefined}
        aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart);
          setChosen(0);
          if (!mentionAt(e.target.value, e.target.selectionStart)) setClosedAt(null);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onBlur={() => setClosedAt(at?.start ?? null)}
        onKeyDown={keys}
      />
      <p role="status" className="sr-only">
        {options.length ? `${plural(options.length, 'name')} to choose from` : ''}
      </p>
      {options.length ? (
        <ul id={listId} role="listbox" aria-label="People to mention" className={cn('absolute left-0 z-20 w-72 max-w-full rounded-lg border border-line bg-raised p-1.5 shadow-xl', above ? 'bottom-full mb-1' : 'top-full mt-1')}>
          {options.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keeps the text box focused, so that nothing closes before the click lands.
              onMouseDown={(e) => {
                e.preventDefault();
                accept(p);
              }}
              onMouseEnter={() => setChosen(i)}
              className={cn('flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5', i === active && 'bg-sunken')}
            >
              <Avatar person={p} className="size-7 text-xs" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{fullName(p)}</span>
                <span className="block truncate text-sm text-muted">{p.jobTitle}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
