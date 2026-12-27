/** The board as it will look after a move, shown while the API is asked to make it. */
export function place<T extends { id: string; status: { id: string } }>(
  cards: T[],
  id: string,
  status: T['status'],
  beforeId: string | null,
): T[] {
  const card = cards.find((c) => c.id === id);
  if (!card) return cards;
  const rest = cards.filter((c) => c.id !== id);
  const at = beforeId ? rest.findIndex((c) => c.id === beforeId) : -1;
  return rest.toSpliced(at < 0 ? rest.length : at, 0, { ...card, status });
}
