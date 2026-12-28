/** Tasks named in a commit, a branch or a pull request, such as EAT-142. Keys that lead to no project are dropped later. */
export function taskRefs(...texts: (string | null | undefined)[]): { key: string; number: number }[] {
  const found = new Map<string, { key: string; number: number }>();
  for (const text of texts) {
    for (const [, key, digits] of (text ?? '').slice(0, 20_000).matchAll(/(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,9})-([1-9]\d{0,6})(?![A-Za-z0-9])/g)) {
      const ref = { key: key!.toUpperCase(), number: Number(digits) };
      found.set(`${ref.key}-${ref.number}`, ref);
      if (found.size >= 50) return [...found.values()];
    }
  }
  return [...found.values()];
}
