export interface ChartPerson {
  id: string;
  managerId: string | null;
  firstName: string;
  lastName: string;
}
export interface ChartNode<P extends ChartPerson> {
  person: P;
  reports: ChartNode<P>[];
  /** Everyone below, not only direct reports. */
  below: number;
}

/**
 * Who reports to whom. Someone whose manager is not in the list stands at the
 * top. So does one person of any circle, so that nobody is ever left out.
 */
export function chartTree<P extends ChartPerson>(people: P[]): ChartNode<P>[] {
  const known = new Set(people.map((p) => p.id));
  const reports = new Map<string, P[]>();
  for (const p of people) if (p.managerId && known.has(p.managerId)) reports.set(p.managerId, [...(reports.get(p.managerId) ?? []), p]);
  const placed = new Set<string>();
  const byName = (a: ChartPerson, b: ChartPerson) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName);
  const grow = (person: P): ChartNode<P> => {
    placed.add(person.id);
    const nodes: ChartNode<P>[] = [];
    for (const r of [...(reports.get(person.id) ?? [])].sort(byName)) if (!placed.has(r.id)) nodes.push(grow(r));
    return { person, reports: nodes, below: nodes.reduce((n, r) => n + 1 + r.below, 0) };
  };
  const top = people.filter((p) => !p.managerId || !known.has(p.managerId)).sort(byName).map(grow);
  for (const p of people) if (!placed.has(p.id)) top.push(grow(p));
  return top.sort((a, b) => b.below - a.below);
}

/** The people above someone, the nearest first. */
export function above(people: ChartPerson[], id: string): string[] {
  const managers = new Map(people.map((p) => [p.id, p.managerId]));
  const line: string[] = [];
  for (let at = managers.get(id); at && managers.has(at) && !line.includes(at) && at !== id; at = managers.get(at)) line.push(at);
  return line;
}
