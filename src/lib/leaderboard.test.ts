import { describe, it, expect } from 'vitest';
import {
  createSingleEliminationBracket,
  reportSingleEliminationResult,
} from '../engine/tournament';
import type { Player, SwissMatch } from '../engine/tournament';
import { emptyState } from './eventStore';
import type { ArchivedEventSummary, EventState } from './eventStore';
import {
  buildLeaderboard,
  eventFinishes,
  placementPoints,
  playerKey,
  scoringSummary,
  seasonOf,
  favoriteDeck,
  seasonsOf,
  topRows,
} from './leaderboard';
import { aliasMap } from './playerAliases';

function players(...names: string[]): Player[] {
  return names.map((name, i) => ({ id: `p${i + 1}`, name }));
}

/** A finished one-round Swiss event where p1 beats p2, p3 beats p4, … */
function swissEvent(
  names: string[],
  createdAt: string,
  overrides: Partial<EventState> = {},
): ArchivedEventSummary {
  const ps = players(...names);
  const matches: SwissMatch[] = [];
  for (let i = 0; i + 1 < ps.length; i += 2) {
    matches.push({
      p1Id: ps[i].id,
      p2Id: ps[i + 1].id,
      round: 1,
      result: 'p1',
      p1Games: 1,
      p2Games: 0,
    });
  }
  return event(
    {
      ...emptyState(),
      mode: 'swiss',
      matchFormat: 'bo1',
      players: ps,
      matches,
      round: 1,
      eventFinished: true,
      ...overrides,
    },
    createdAt,
  );
}

function event(state: EventState, createdAt: string): ArchivedEventSummary {
  return {
    id: `ev-${createdAt}-${Math.random()}`,
    slug: 'ev',
    name: 'Event',
    description: '',
    location: '',
    created_at: createdAt,
    updated_at: createdAt,
    state,
  };
}

describe('placementPoints', () => {
  it('scores the podium by exact place', () => {
    expect(placementPoints(1, 16)).toBe(10);
    expect(placementPoints(2, 16)).toBe(7);
    expect(placementPoints(3, 16)).toBe(5);
  });

  it('gives top 8 points only when the field is bigger than 8', () => {
    expect(placementPoints(8, 16)).toBe(2);
    expect(placementPoints(9, 16)).toBe(1);
    expect(placementPoints(4, 8)).toBe(1);
  });

  it('gives participation points to an unplaced player', () => {
    expect(placementPoints(null, 8)).toBe(1);
  });
});

describe('playerKey', () => {
  it('ignores case and surrounding spaces', () => {
    expect(playerKey('  Galih ')).toBe(playerKey('galih'));
  });

  it('ignores an in-game handle in brackets', () => {
    expect(playerKey('Galih (Mikazel18)')).toBe(playerKey('Galih'));
    expect(playerKey('Arya Tav (LifeJouzu)')).toBe(playerKey('arya tav'));
  });

  it('keeps names that only share letters apart', () => {
    expect(playerKey('Ika')).not.toBe(playerKey('Fika'));
    expect(playerKey('Ade')).not.toBe(playerKey('Raden Astra'));
    expect(playerKey('Naufal')).not.toBe(playerKey('Naufan'));
  });

  it('maps listed nicknames to one player', () => {
    const aliases = aliasMap([['arya tav', 'arya tavaris', 'tavaris']]);
    expect(playerKey('Tavaris', aliases)).toBe('arya tav');
    expect(playerKey('Arya Tavaris ', aliases)).toBe('arya tav');
    expect(playerKey('Arya Tav (LifeJouzu)', aliases)).toBe('arya tav');
    expect(playerKey('Arya', aliases)).toBe('arya');
  });

  it('falls back to the whole name when it is only a handle', () => {
    expect(playerKey('(Mikazel18)')).toBe('(mikazel18)');
  });
});

describe('eventFinishes', () => {
  it('skips cancelled events', () => {
    const ev = swissEvent(['A', 'B'], '2026-10-01T10:00:00Z', {
      eventFinished: false,
    });
    expect(eventFinishes(ev.state)).toBeNull();
  });

  it('skips events the organizer left off the leaderboard', () => {
    const off = swissEvent(['A', 'B'], '2026-10-01T10:00:00Z', {
      countsTowardLeaderboard: false,
    });
    expect(eventFinishes(off.state)).toBeNull();
    const on = swissEvent(['A', 'B'], '2026-10-01T10:00:00Z', {
      countsTowardLeaderboard: true,
    });
    expect(eventFinishes(on.state)).toHaveLength(2);
  });

  it('counts older events saved without the setting', () => {
    const ev = swissEvent(['A', 'B'], '2026-10-01T10:00:00Z');
    expect(ev.state.countsTowardLeaderboard).toBeUndefined();
    expect(eventFinishes(ev.state)).toHaveLength(2);
  });

  it('places a single elimination winner first', () => {
    const ps = players('A', 'B', 'C', 'D');
    let bracket = createSingleEliminationBracket(ps);
    for (const m of bracket.rounds[0]) {
      bracket = reportSingleEliminationResult(bracket, m.id, m.p1Id!);
    }
    const final = bracket.rounds[1][0];
    bracket = reportSingleEliminationResult(bracket, final.id, final.p1Id!);
    const finishes = eventFinishes({
      ...emptyState(),
      mode: 'single',
      players: ps,
      singleBracket: bracket,
      eventFinished: true,
    })!;
    const champion = finishes.find((f) => f.place === 1)!;
    expect(champion.player.id).toBe(final.p1Id);
    expect(finishes.filter((f) => f.place === 3)).toHaveLength(2);
  });
});

describe('buildLeaderboard', () => {
  it('merges players whose names differ only in case', () => {
    const rows = buildLeaderboard([
      swissEvent(['galih', 'Budi'], '2026-10-01T10:00:00Z'),
      swissEvent(['Galih ', 'Budi'], '2026-10-08T10:00:00Z'),
    ]);
    const galih = rows.find((r) => r.key === 'galih')!;
    expect(galih.events).toBe(2);
    expect(galih.gold).toBe(2);
    expect(galih.points).toBe(20);
    // Most recent spelling wins.
    expect(galih.name).toBe('Galih');
    expect(rows[0].key).toBe('galih');
  });

  it('shows the deck a player brought most often', () => {
    const withDeck = (date: string, d1: string, d2?: string) => {
      const ev = swissEvent(['Galih', 'Budi'], date);
      ev.state.players[0].deckPokemon1 = d1;
      ev.state.players[0].deckPokemon2 = d2;
      return ev;
    };
    const rows = buildLeaderboard([
      withDeck('2026-10-01T10:00:00Z', '887', '164'),
      // Same deck, slots swapped: still counts towards Dragapult/Noctowl.
      withDeck('2026-10-08T10:00:00Z', '164', '887'),
      withDeck('2026-10-15T10:00:00Z', '25'),
      // No deck recorded: doesn't count for any deck.
      swissEvent(['Galih', 'Budi'], '2026-10-22T10:00:00Z'),
    ]);
    const galih = rows.find((r) => r.key === 'galih')!;
    expect(galih.deckPokemon1).toBe('164');
    expect(galih.deckPokemon2).toBe('887');
  });

  it('filters by season', () => {
    const events = [
      swissEvent(['Galih', 'Budi'], '2026-08-01T10:00:00Z'),
      swissEvent(['Budi', 'Galih'], '2026-10-01T10:00:00Z'),
    ];
    const october = buildLeaderboard(events, '2026-10');
    expect(october[0].key).toBe('budi');
    expect(october[0].events).toBe(1);
  });

  it('leaves out a player who opted out, without moving anyone up', () => {
    // Galih beats Budi, Caca beats Dodi; Galih plays for fun.
    const ev = swissEvent(
      ['Galih', 'Budi', 'Caca', 'Dodi'],
      '2026-10-01T10:00:00Z',
    );
    ev.state.players[0].countsTowardLeaderboard = false;
    const rows = buildLeaderboard([ev]);
    expect(rows.map((r) => r.key)).not.toContain('galih');
    // Caca shares 1st with the unranked Galih: still 1st, not promoted past
    // anyone, and Budi is not handed Galih's place.
    const caca = rows.find((r) => r.key === 'caca');
    const budi = rows.find((r) => r.key === 'budi');
    expect(caca?.gold).toBe(1);
    expect(budi?.gold).toBe(0);
  });

  it('leaves out events that do not count', () => {
    const events = [
      swissEvent(['Galih', 'Budi'], '2026-10-01T10:00:00Z'),
      swissEvent(['Budi', 'Galih', 'Casual'], '2026-10-08T10:00:00Z', {
        countsTowardLeaderboard: false,
      }),
    ];
    const rows = buildLeaderboard(events);
    expect(rows.map((r) => r.key)).toEqual(['galih', 'budi']);
    expect(rows[0].events).toBe(1);
    expect(rows[1].events).toBe(1);
  });

  it('shares a rank between players level on everything', () => {
    const rows = buildLeaderboard([
      swissEvent(['A', 'B'], '2026-10-01T10:00:00Z'),
      swissEvent(['B', 'A'], '2026-10-02T10:00:00Z'),
    ]);
    expect(rows.map((r) => r.rank)).toEqual([1, 1]);
  });

  it('counts a name only once per event', () => {
    const rows = buildLeaderboard([
      swissEvent(['Galih', 'galih'], '2026-10-01T10:00:00Z'),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].events).toBe(1);
    expect(rows[0].points).toBe(10);
  });
});

describe('favoriteDeck', () => {
  it('breaks a tie with the most recent deck', () => {
    expect(
      favoriteDeck([{ deckPokemon1: '25' }, { deckPokemon1: '6' }]),
    ).toEqual({ deckPokemon1: '6' });
  });

  it('has no favorite without any deck', () => {
    expect(favoriteDeck([])).toBeUndefined();
  });
});

describe('topRows', () => {
  it('keeps everyone tied for the last place shown', () => {
    const rows = buildLeaderboard([
      swissEvent(['A', 'B', 'C', 'D'], '2026-10-01T10:00:00Z'),
    ]);
    // A and C won (1st), B and D lost (3rd).
    expect(topRows(rows, 1).map((r) => r.key)).toEqual(['a', 'c']);
    expect(topRows(rows, 3)).toHaveLength(4);
  });
});

describe('seasons', () => {
  it('cuts seasons by calendar month, newest first', () => {
    expect(seasonOf('2026-11-15T10:00:00Z')).toEqual({
      key: '2026-11',
      label: 'Nov 2026',
    });
    const seasons = seasonsOf([
      swissEvent(['A', 'B'], '2026-08-01T10:00:00Z'),
      swissEvent(['A', 'B'], '2026-11-01T10:00:00Z'),
    ]);
    expect(seasons.map((s) => s.key)).toEqual(['2026-11', '2026-08']);
  });

  it('has no season made only of events that do not count', () => {
    const seasons = seasonsOf([
      swissEvent(['A', 'B'], '2026-08-01T10:00:00Z'),
      swissEvent(['A', 'B'], '2026-11-01T10:00:00Z', {
        countsTowardLeaderboard: false,
      }),
    ]);
    expect(seasons.map((s) => s.key)).toEqual(['2026-08']);
  });
});

describe('scoringSummary', () => {
  it('reads the scoring table', () => {
    expect(scoringSummary()).toBe(
      '1st = 10, 2nd = 7, 3rd = 5, top 8 = 2, played = 1',
    );
  });
});
