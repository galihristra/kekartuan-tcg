import { describe, expect, it } from 'vitest';
import { applyEntryEdit } from './playerEntry';

describe('applyEntryEdit', () => {
  const galih = { id: 'p1', name: 'Galih', deckPokemon1: '887' };

  it('stores an opt-out as false', () => {
    const next = applyEntryEdit(galih, {
      deckPokemon1: '887',
      deckPokemon2: null,
      countsTowardLeaderboard: false,
    });
    expect(next.countsTowardLeaderboard).toBe(false);
    expect(next.deckPokemon2).toBeUndefined();
  });

  it('drops the flag again when the player counts', () => {
    const next = applyEntryEdit(
      { ...galih, countsTowardLeaderboard: false },
      {
        deckPokemon1: '65',
        deckPokemon2: '477',
        countsTowardLeaderboard: true,
      },
    );
    expect('countsTowardLeaderboard' in next).toBe(false);
    expect(next.deckPokemon1).toBe('65');
  });
});
