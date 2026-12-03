import type { Player } from '../engine/tournament';

/** Everything the organizer can change about one player's entry from the
 *  deck dialog: their deck and whether their result counts. */
export interface PlayerEntryEdit {
  deckPokemon1: string | null;
  deckPokemon2: string | null;
  countsTowardLeaderboard: boolean;
}

/** The player with the edit applied. Counting is the default, so it is
 *  stored only when it's off, keeping old and new rows alike. */
export function applyEntryEdit(player: Player, edit: PlayerEntryEdit): Player {
  const next: Player = {
    ...player,
    deckPokemon1: edit.deckPokemon1 ?? undefined,
    deckPokemon2: edit.deckPokemon2 ?? undefined,
  };
  if (edit.countsTowardLeaderboard) {
    delete next.countsTowardLeaderboard;
  } else {
    next.countsTowardLeaderboard = false;
  }
  return next;
}
