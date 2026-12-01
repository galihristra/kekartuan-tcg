/**
 * Spellings that belong to one player, for the cases the automatic matching
 * (ignoring case, extra spaces and a bracketed handle) can't catch, like
 * "Arya Tav" and "Tavaris". Each group lists every spelling in lowercase,
 * the name to match on first.
 *
 * Only add people known to be the same: a wrong merge hands one player's
 * results to another. A name in no group is matched as typed.
 */
export const PLAYER_ALIASES: readonly (readonly string[])[] = [
  // Confirmed by Galih on 2026-12-01. Naufal and Naufan are two people.
  ['arya tav', 'arya', 'arya t.', 'arya tavaris', 'tavaris', 'tav'],
  ['kris', 'kriss'],
  ['fayshal', 'fay'],
  ['jojo', 'jo'],
  ['hilmi', 'hilmy'],
  ['syarif angkawijaya', 'syarif'],
  ['albert lowell', 'albert'],
];

/** Every spelling in `groups`, pointing at its group's first name. */
export function aliasMap(
  groups: readonly (readonly string[])[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const group of groups) {
    const [main] = group;
    if (main === undefined) continue;
    for (const name of group) map.set(name, main);
  }
  return map;
}
