interface Person {
  id: string;
  firstName: string;
  lastName: string;
}
const nameOf = (p: Person) => `${p.firstName} ${p.lastName}`;

/** What is being typed after an "@", when the caret is inside one. */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const found = /(?:^|[\s(])@([^\s@][^\n@]{0,60})?$/.exec(text.slice(0, caret));
  if (!found) return null;
  const query = found[1] ?? '';
  return { start: caret - query.length - 1, query };
}

/** People whose name, or any part of it, begins with what was typed. */
export function suggest<P extends Person>(people: P[], query: string): P[] {
  const q = query.toLowerCase();
  return people.filter((p) => [nameOf(p), p.lastName].some((n) => n.toLowerCase().startsWith(q))).slice(0, 6);
}

/** Everyone the text names. */
export const mentioned = <P extends Person>(text: string, people: P[]): P[] => people.filter((p) => text.includes(`@${nameOf(p)}`));

/** Splits a comment so that the names in it can stand out. */
export function pieces(text: string, people: Person[]): { text: string; mention: boolean }[] {
  const names = people.map((p) => `@${nameOf(p)}`).sort((a, b) => b.length - a.length);
  if (!names.length) return [{ text, mention: false }];
  const pattern = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`);
  return text
    .split(pattern)
    .filter(Boolean)
    .map((part) => ({ text: part, mention: names.includes(part) }));
}
