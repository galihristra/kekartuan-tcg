import { describe, it, expect } from 'vitest';
import {
  createSingleEliminationBracket,
  reportSingleEliminationResult,
} from '../engine/tournament';
import type { Player, SwissMatch } from '../engine/tournament';
import { emptyState } from './eventStore';
import type { ArchivedEventSummary, EventState } from './eventStore';
import {
  buildPlayerStats,
  decidedMatches,
  deckName,
  everyDeckEntered,
  formatMatchCount,
  formatRecord,
  formatWinRate,
  winRate,
} from './playerStats';

// National dex ids, so deckName has real names to print.
const ALAKAZAM = '65';
const DUSKNOIR = '477';
const DRAGAPULT = '887';
const GRIMMSNARL = '861';

function player(
  id: string,
  name: string,
  deckPokemon1?: string,
  deckPokemon2?: string,
): Player {
  return { id, name, deckPokemon1, deckPokemon2 };
}

function match(
  p1Id: string,
  p2Id: string,
  round: number,
  result: SwissMatch['result'],
  extra: Partial<SwissMatch> = {},
): SwissMatch {
  return { p1Id, p2Id, round, result, ...extra };
}

function event(
  createdAt: string,
  players: Player[],
  matches: SwissMatch[],
  overrides: Partial<EventState> = {},
): ArchivedEventSummary {
  const round = Math.max(1, ...matches.map((m) => m.round));
  return {
    id: `ev-${createdAt}`,
    slug: 'ev',
    name: 'Event',
    description: '',
    location: '',
    created_at: createdAt,
    updated_at: createdAt,
    state: {
      ...emptyState(),
      mode: 'swiss',
      matchFormat: 'bo1',
      players,
      matches,
      round,
      eventFinished: true,
      ...overrides,
    },
  };
}

describe('winRate and formatting', () => {
  it('counts a draw as a match that was not won', () => {
    expect(winRate({ wins: 2, losses: 1, draws: 1 })).toBe(0.5);
  });

  it('has no rate without matches', () => {
    expect(winRate({ wins: 0, losses: 0, draws: 0 })).toBeNull();
    expect(formatWinRate({ wins: 0, losses: 0, draws: 0 })).toBe('–');
  });

  it('rounds to a whole percent and shows draws in the middle only when there are some', () => {
    expect(formatWinRate({ wins: 6, losses: 5, draws: 0 })).toBe('55%');
    expect(formatRecord({ wins: 6, losses: 5, draws: 0 })).toBe('6–5');
    expect(formatRecord({ wins: 6, losses: 5, draws: 1 })).toBe('6–1–5');
  });

  it('spells out the match count, draws included', () => {
    expect(formatMatchCount({ wins: 8, losses: 4, draws: 0 })).toBe(
      '12 Matches',
    );
    expect(formatMatchCount({ wins: 1, losses: 0, draws: 0 })).toBe('1 Match');
    expect(formatMatchCount({ wins: 0, losses: 0, draws: 1 })).toBe('1 Match');
  });

  it('names a deck from one or two Pokémon', () => {
    expect(deckName({ deckPokemon1: ALAKAZAM, deckPokemon2: DUSKNOIR })).toBe(
      'Alakazam / Dusknoir',
    );
    expect(deckName({ deckPokemon1: DRAGAPULT })).toBe('Dragapult');
  });
});

describe('everyDeckEntered', () => {
  it('needs at least one Pokémon from every player', () => {
    const ok = event(
      '2026-11-01T10:00:00Z',
      [player('a', 'A', DRAGAPULT), player('b', 'B', ALAKAZAM, DUSKNOIR)],
      [],
    );
    const missing = event(
      '2026-11-01T10:00:00Z',
      [player('a', 'A', DRAGAPULT), player('b', 'B')],
      [],
    );
    expect(everyDeckEntered(ok.state)).toBe(true);
    expect(everyDeckEntered(missing.state)).toBe(false);
  });
});

describe('decidedMatches', () => {
  it('skips byes, unplayed matches and drop forfeits', () => {
    const ev = event(
      '2026-11-01T10:00:00Z',
      [player('a', 'A'), player('b', 'B'), player('c', 'C')],
      [
        match('a', 'b', 1, 'p1'),
        { p1Id: 'c', round: 1, isBye: true },
        match('a', 'c', 2, 'p2', { forfeited: true }),
        match('b', 'c', 2, null),
      ],
    );
    expect(decidedMatches(ev.state)).toEqual([
      { p1Id: 'a', p2Id: 'b', winnerId: 'a', doubleLoss: false },
    ]);
  });

  it('reads top cut matches but not the byes a bracket hands out', () => {
    const players = ['a', 'b', 'c'].map((id) => player(id, id.toUpperCase()));
    let bracket = createSingleEliminationBracket(players);
    // Three players in a bracket of four: one of them starts with a bye.
    const firstRound = bracket.rounds[0].find(
      (m) => m.p1Id !== null && m.p2Id !== null,
    )!;
    bracket = reportSingleEliminationResult(
      bracket,
      firstRound.id,
      firstRound.p1Id!,
    );
    const ev = event('2026-11-01T10:00:00Z', players, [], {
      mode: 'single',
      singleBracket: bracket,
    });
    const decided = decidedMatches(ev.state);
    expect(decided).toHaveLength(1);
    expect(decided[0].winnerId).toBe(firstRound.p1Id);
  });
});

describe('buildPlayerStats', () => {
  const lab = [
    event(
      '2026-10-01T10:00:00Z',
      [
        player('me', 'Arkan', ALAKAZAM, DUSKNOIR),
        player('x', 'X', DRAGAPULT),
        player('y', 'Y', GRIMMSNARL),
      ],
      [
        match('me', 'x', 1, 'p1'),
        match('y', 'me', 2, 'draw'),
        match('me', 'y', 3, 'double_loss'),
      ],
    ),
    // Same deck, slots swapped, a month later: still one deck.
    event(
      '2026-11-01T10:00:00Z',
      [player('me', 'arkan ', DUSKNOIR, ALAKAZAM), player('x', 'X', DRAGAPULT)],
      [match('x', 'me', 1, 'p2'), match('me', 'x', 2, 'p1')],
    ),
    // A deck missing from someone else: counts for the record only.
    event(
      '2026-11-15T10:00:00Z',
      [player('me', 'Arkan', DRAGAPULT), player('x', 'X')],
      [match('me', 'x', 1, 'p2')],
    ),
  ];

  it('totals every finished event, double losses as losses', () => {
    const stats = buildPlayerStats(lab, 'arkan');
    expect(stats.events).toBe(3);
    expect(stats.overall).toEqual({ wins: 3, losses: 2, draws: 1 });
    expect(stats.eventsWithoutDecks).toBe(1);
  });

  it('follows the leaderboard in matching by email first', () => {
    const signedUp = lab.map((ev) => ({
      ...ev,
      state: {
        ...ev.state,
        players: ev.state.players.map((p) => ({ ...p })),
      },
    }));
    // Two different Arkans signed up for the last two events; the first
    // event's name-only Arkan can't be given to either of them.
    signedUp[1].state.players[0].registrationId = 'reg-1';
    signedUp[2].state.players[0].registrationId = 'reg-2';
    const identities = new Map([
      ['reg-1', 'arkan-1'],
      ['reg-2', 'arkan-2'],
    ]);
    expect(
      buildPlayerStats(signedUp, 'id:arkan-1', undefined, identities).events,
    ).toBe(1);
    expect(
      buildPlayerStats(signedUp, 'arkan', undefined, identities).events,
    ).toBe(1);
  });

  it('skips events left off the leaderboard, record and decks alike', () => {
    const withCasual = [
      ...lab,
      event(
        '2026-11-20T10:00:00Z',
        [player('me', 'Arkan', GRIMMSNARL), player('x', 'X', DRAGAPULT)],
        [match('me', 'x', 1, 'p1')],
        { countsTowardLeaderboard: false },
      ),
    ];
    const stats = buildPlayerStats(withCasual, 'arkan');
    expect(stats.events).toBe(3);
    expect(stats.overall).toEqual({ wins: 3, losses: 2, draws: 1 });
    expect(stats.decks).toHaveLength(1);
  });

  it('skips an event the player opted out of, but not their opponents', () => {
    const casual = event(
      '2026-11-20T10:00:00Z',
      [
        {
          ...player('me', 'Arkan', GRIMMSNARL),
          countsTowardLeaderboard: false,
        },
        player('x', 'X', DRAGAPULT),
      ],
      [match('me', 'x', 1, 'p1')],
    );
    const mine = buildPlayerStats([...lab, casual], 'arkan');
    expect(mine.events).toBe(3);
    expect(mine.overall).toEqual({ wins: 3, losses: 2, draws: 1 });
    const theirs = buildPlayerStats([casual], 'x');
    expect(theirs.overall).toEqual({ wins: 0, losses: 1, draws: 0 });
  });

  it('keeps deck stats to events where every deck was entered', () => {
    const stats = buildPlayerStats(lab, 'arkan');
    expect(stats.decks).toHaveLength(1);
    const [deck] = stats.decks;
    expect(deck.events).toBe(2);
    expect({ wins: deck.wins, losses: deck.losses, draws: deck.draws }).toEqual(
      { wins: 3, losses: 1, draws: 1 },
    );
    // Printed in the order of the latest entry.
    expect(deckName(deck)).toBe('Dusknoir / Alakazam');
    expect(stats.mostPlayed).toBe(deck);
    expect(stats.mostSuccessful).toBe(deck);
  });

  it('counts only the season asked for', () => {
    const stats = buildPlayerStats(lab, 'arkan', '2026-10');
    expect(stats.events).toBe(1);
    expect(stats.overall).toEqual({ wins: 1, losses: 1, draws: 1 });
  });

  it('skips events that never finished', () => {
    const unfinished = event(
      '2026-11-20T10:00:00Z',
      [player('me', 'Arkan', ALAKAZAM), player('x', 'X', DRAGAPULT)],
      [match('me', 'x', 1, 'p1')],
      { eventFinished: false },
    );
    expect(buildPlayerStats([unfinished], 'arkan').events).toBe(0);
  });

  it('picks most played and most successful separately', () => {
    const decks = (d1: string, d2?: string) => [
      player('me', 'Arkan', d1, d2),
      player('x', 'X', GRIMMSNARL),
    ];
    const twoOne = [
      match('me', 'x', 1, 'p1'),
      match('me', 'x', 2, 'p1'),
      match('me', 'x', 3, 'p2'),
    ];
    const events = [
      // Alakazam: three events, 3–3.
      ...['01', '02', '03'].map((day) =>
        event(`2026-09-${day}T10:00:00Z`, decks(ALAKAZAM, DUSKNOIR), [
          match('me', 'x', 1, 'p1'),
          match('me', 'x', 2, 'p2'),
        ]),
      ),
      // Dragapult: two events, 4–2.
      event('2026-09-10T10:00:00Z', decks(DRAGAPULT), twoOne),
      event('2026-09-11T10:00:00Z', decks(DRAGAPULT), twoOne),
      // Grimmsnarl: one event, 3–0. Best rate, but a single event.
      event('2026-09-22T10:00:00Z', decks(GRIMMSNARL), [
        match('me', 'x', 1, 'p1'),
        match('me', 'x', 2, 'p1'),
        match('me', 'x', 3, 'p1'),
      ]),
    ];
    const stats = buildPlayerStats(events, 'arkan');
    expect(stats.mostPlayed && deckName(stats.mostPlayed)).toBe(
      'Alakazam / Dusknoir',
    );
    expect(stats.mostSuccessful && deckName(stats.mostSuccessful)).toBe(
      'Dragapult',
    );
    // The list itself is just best win rate first.
    expect(stats.decks.map(deckName)).toEqual([
      'Grimmsnarl',
      'Dragapult',
      'Alakazam / Dusknoir',
    ]);
  });

  it('falls back to every winning deck when none has enough matches', () => {
    const events = [
      event(
        '2026-09-01T10:00:00Z',
        [player('me', 'Arkan', DRAGAPULT), player('x', 'X', GRIMMSNARL)],
        [match('me', 'x', 1, 'p1')],
      ),
      event(
        '2026-09-08T10:00:00Z',
        [player('me', 'Arkan', GRIMMSNARL), player('x', 'X', GRIMMSNARL)],
        [match('me', 'x', 1, 'p2')],
      ),
    ];
    const stats = buildPlayerStats(events, 'arkan');
    expect(stats.mostSuccessful && deckName(stats.mostSuccessful)).toBe(
      'Dragapult',
    );
  });

  it('never calls a losing deck the most successful', () => {
    const lost = [
      match('me', 'x', 1, 'p2'),
      match('me', 'x', 2, 'p2'),
      match('me', 'x', 3, 'p2'),
    ];
    const decks = (d1: string) => [
      player('me', 'Zed', d1),
      player('x', 'X', GRIMMSNARL),
    ];
    // 0–6 over two events: plenty of matches, no wins.
    const losing = [
      event('2026-08-01T10:00:00Z', decks(DRAGAPULT), lost),
      event('2026-08-08T10:00:00Z', decks(DRAGAPULT), lost),
    ];
    expect(buildPlayerStats(losing, 'zed').mostSuccessful).toBeUndefined();

    // A 2–1 deck is still a winning one, even short of 5 matches.
    const withWinner = [
      ...losing,
      event('2026-08-15T10:00:00Z', decks(ALAKAZAM), [
        match('me', 'x', 1, 'p1'),
        match('me', 'x', 2, 'p1'),
        match('me', 'x', 3, 'p2'),
      ]),
    ];
    const stats = buildPlayerStats(withWinner, 'zed');
    expect(stats.mostSuccessful && deckName(stats.mostSuccessful)).toBe(
      'Alakazam',
    );
  });
});
