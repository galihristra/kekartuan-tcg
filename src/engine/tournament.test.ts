import { describe, it, expect, vi } from 'vitest';
import {
  computeStandings,
  generateSwissPairings,
  generateRoundRobinSchedule,
  applyGameWin,
  dropPlayer,
  matchesThroughRound,
  createSingleEliminationBracket,
  reportSingleEliminationResult,
  canUndoSingleEliminationResult,
  undoSingleEliminationResult,
  singleEliminationChampion,
  singleEliminationPlacings,
  createDoubleEliminationBracket,
  reportDoubleEliminationResult,
  doubleEliminationChampion,
  doubleEliminationPlacings,
} from './tournament';
import type { Player, SwissMatch } from './tournament';

function makePlayers(n: number): Player[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
  }));
}

describe('Swiss pairing', () => {
  it.each([4, 5, 6, 7, 8, 16])(
    'pairs every player exactly once per round for n=%i',
    (n) => {
      const players = makePlayers(n);
      const matches: SwissMatch[] = [];
      const rounds = Math.ceil(Math.log2(n)) + 1;
      const byeLog: Record<string, number> = {};

      for (let r = 1; r <= rounds; r++) {
        const { pairings, byePlayerId } = generateSwissPairings(
          players,
          matches,
          r,
        );
        const seen = new Set<string>();
        pairings.forEach(({ p1Id, p2Id }) => {
          expect(seen.has(p1Id)).toBe(false);
          expect(seen.has(p2Id)).toBe(false);
          seen.add(p1Id);
          seen.add(p2Id);
          const rand = Math.random();
          const result = rand < 0.45 ? 'p1' : rand < 0.9 ? 'p2' : 'draw';
          matches.push({
            p1Id,
            p2Id,
            result,
            p1Games: 2,
            p2Games: 1,
            round: r,
          });
        });
        if (byePlayerId) {
          expect(seen.has(byePlayerId)).toBe(false);
          seen.add(byePlayerId);
          matches.push({ isBye: true, p1Id: byePlayerId, round: r });
          byeLog[byePlayerId] = (byeLog[byePlayerId] || 0) + 1;
        }
        expect(seen.size).toBe(n);
      }
      expect(Object.values(byeLog).every((c) => c <= 1) || n % 2 === 0).toBe(
        true,
      );

      const standings = computeStandings(players, matches);
      expect(standings.length).toBe(n);
      // points should be non-increasing down the standings
      for (let i = 1; i < standings.length; i++) {
        expect(standings[i - 1].points).toBeGreaterThanOrEqual(
          standings[i].points,
        );
      }
    },
  );
});

describe('Swiss pairing avoids avoidable rematches', () => {
  // Regression test for the bug where the pairer forced a rematch even
  // though a valid rematch-free pairing existed for the round. With
  // players processed in order [p1..p6] (order === input order in round 1,
  // once the shuffle is neutralized below) and this history:
  //   p1-p2, p2-p4, p2-p5, p2-p6
  // a naive greedy first-fit pairs p1 with p3 immediately (the first player
  // p1 hasn't faced), which strands p2 — every other player left (p4, p5,
  // p6) is someone p2 has already played, forcing a rematch. A valid
  // rematch-free pairing does exist (p1-p4, p2-p3, p5-p6); only a
  // backtracking search finds it.
  it('backtracks out of a dead end instead of forcing a rematch', () => {
    const players = makePlayers(6);
    const forbidden: SwissMatch[] = [
      {
        p1Id: 'p1',
        p2Id: 'p2',
        round: 0,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      {
        p1Id: 'p2',
        p2Id: 'p4',
        round: 0,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      {
        p1Id: 'p2',
        p2Id: 'p5',
        round: 0,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      {
        p1Id: 'p2',
        p2Id: 'p6',
        round: 0,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
    ];
    const forbiddenKeys = new Set(
      forbidden.map((m) => [m.p1Id, m.p2Id!].sort().join('|')),
    );

    // Round 1 pairs by a random shuffle of the roster; pin it to the
    // identity permutation so the pairing order is deterministic (p1..p6).
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const { pairings, byePlayerId } = generateSwissPairings(
        players,
        forbidden,
        1,
      );
      expect(byePlayerId).toBeNull();
      expect(pairings).toHaveLength(3);
      const seen = new Set<string>();
      pairings.forEach(({ p1Id, p2Id }) => {
        const key = [p1Id, p2Id].sort().join('|');
        expect(forbiddenKeys.has(key)).toBe(false);
        expect(seen.has(p1Id)).toBe(false);
        expect(seen.has(p2Id)).toBe(false);
        seen.add(p1Id);
        seen.add(p2Id);
      });
      expect(seen.size).toBe(6);
    } finally {
      randomSpy.mockRestore();
    }
  });
});

describe('Standings match history', () => {
  it('records the round and per-player outcome of every match, byes included', () => {
    const players = makePlayers(3);
    const matches: SwissMatch[] = [
      {
        p1Id: 'p1',
        p2Id: 'p2',
        round: 1,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      { p1Id: 'p3', round: 1, isBye: true },
      {
        p1Id: 'p1',
        p2Id: 'p3',
        round: 2,
        result: 'draw',
        p1Games: 1,
        p2Games: 1,
      },
      { p1Id: 'p2', round: 2, isBye: true },
    ];
    const byId = Object.fromEntries(
      computeStandings(players, matches).map((r) => [r.id, r]),
    );

    expect(
      byId.p1.opponents.map((o) => ({
        id: o.id,
        round: o.round,
        result: o.result,
      })),
    ).toEqual([
      { id: 'p2', round: 1, result: 'W' },
      { id: 'p3', round: 2, result: 'D' },
    ]);
    expect(byId.p1.byeRounds).toEqual([]);

    // The loser sees the mirrored outcome, and a bye is history without an
    // opponent (so it must not land in the tiebreaker averages).
    expect(byId.p2.opponents.map((o) => o.result)).toEqual(['L']);
    expect(byId.p2.byeRounds).toEqual([2]);
    expect(byId.p3.byeRounds).toEqual([1]);
    expect(byId.p3.opponents.map((o) => o.id)).toEqual(['p1']);
  });

  it('carries each match game score into the opponent breakdown', () => {
    const players = makePlayers(2);
    const matches: SwissMatch[] = [
      {
        p1Id: 'p1',
        p2Id: 'p2',
        round: 1,
        result: 'p2',
        p1Games: 1,
        p2Games: 2,
      },
    ];
    const byId = Object.fromEntries(
      computeStandings(players, matches, 'league').map((r) => [r.id, r]),
    );

    // Each side sees the score from its own point of view.
    expect(byId.p1.opponents).toMatchObject([
      { result: 'L', gamesFor: 1, gamesAgainst: 2 },
    ]);
    expect(byId.p2.opponents).toMatchObject([
      { result: 'W', gamesFor: 2, gamesAgainst: 1 },
    ]);
  });

  it('flags a forfeited match in the opponent breakdown', () => {
    const players = makePlayers(2);
    const { matches } = dropPlayer(
      players,
      [
        {
          p1Id: 'p1',
          p2Id: 'p2',
          round: 1,
          result: null,
          p1Games: 0,
          p2Games: 0,
        },
      ],
      'p2',
    );
    const byId = Object.fromEntries(
      computeStandings(players, matches, 'league').map((r) => [r.id, r]),
    );

    expect(byId.p1.opponents).toMatchObject([
      { result: 'W', gamesFor: 2, gamesAgainst: 0, forfeited: true },
    ]);
  });
});

describe('Time-limit results', () => {
  // p1 and p2 run out of time; p3 and p4 play a normal match alongside them.
  const players = makePlayers(4);
  const timedOut = (result: 'draw' | 'double_loss'): SwissMatch[] => [
    { p1Id: 'p1', p2Id: 'p2', round: 1, result, p1Games: 0, p2Games: 0 },
    { p1Id: 'p3', p2Id: 'p4', round: 1, result: 'p1', p1Games: 1, p2Games: 0 },
  ];

  it('gives each side of a draw 1 point and a draw on their record', () => {
    const byId = Object.fromEntries(
      computeStandings(players, timedOut('draw'), 'swiss-bo1').map((r) => [
        r.id,
        r,
      ]),
    );

    for (const id of ['p1', 'p2']) {
      expect(byId[id]).toMatchObject({
        points: 1,
        wins: 0,
        draws: 1,
        losses: 0,
      });
      expect(byId[id].mw).toBeCloseTo(1 / 3);
      expect(byId[id].opponents).toMatchObject([{ result: 'D' }]);
    }
  });

  it('gives both sides of a double loss 0 points and a loss', () => {
    const byId = Object.fromEntries(
      computeStandings(players, timedOut('double_loss'), 'swiss-bo1').map(
        (r) => [r.id, r],
      ),
    );

    for (const id of ['p1', 'p2']) {
      expect(byId[id]).toMatchObject({
        points: 0,
        wins: 0,
        draws: 0,
        losses: 1,
      });
      // Counted as a played match, so MW% falls to its 33.3% floor.
      expect(byId[id].mw).toBeCloseTo(1 / 3);
      expect(byId[id].opponents).toMatchObject([
        { result: 'L', doubleLoss: true },
      ]);
    }
    // An ordinary loss carries no double-loss flag.
    expect(byId.p4.opponents[0].doubleLoss).toBeUndefined();
  });

  it("counts a double loss as a loss in an opponent's OMW%", () => {
    const matches: SwissMatch[] = [
      ...timedOut('double_loss'),
      {
        p1Id: 'p1',
        p2Id: 'p3',
        round: 2,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      {
        p1Id: 'p2',
        p2Id: 'p4',
        round: 2,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
    ];
    const byId = Object.fromEntries(
      computeStandings(players, matches).map((r) => [r.id, r]),
    );

    // p1 is 1-0-1 after a double loss and a win: 3 of a possible 6 points.
    expect(byId.p1.mw).toBeCloseTo(0.5);
    // p3 faced p4 (0-2, floored to 33.3%) and p1 (50%).
    expect(byId.p3.omw).toBeCloseTo((1 / 3 + 0.5) / 2);
  });
});

describe('Single elimination', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 13, 16])(
    'produces exactly one valid champion for n=%i',
    (n) => {
      const players = makePlayers(n);
      const ids = new Set(players.map((p) => p.id));
      let bracket = createSingleEliminationBracket(players);

      // Re-read each round from the latest bracket: reporting returns a new
      // bracket, so the previous one never sees players advance.
      for (let r = 0; r < bracket.rounds.length; r++) {
        for (const m of bracket.rounds[r]) {
          if (!m.winnerId && m.p1Id && m.p2Id) {
            bracket = reportSingleEliminationResult(
              bracket,
              m.id,
              Math.random() < 0.5 ? m.p1Id : m.p2Id,
            );
          }
        }
      }
      const final = bracket.rounds[bracket.rounds.length - 1][0];
      expect(final.winnerId).toBeTruthy();
      expect(ids.has(final.winnerId!)).toBe(true);
    },
  );
});

describe('Single elimination advancement', () => {
  it('waits for both semifinals before the final has a winner', () => {
    let bracket = createSingleEliminationBracket(makePlayers(4));
    const [semi1, semi2] = bracket.rounds[0];
    bracket = reportSingleEliminationResult(bracket, semi1.id, semi1.p1Id!);
    expect(singleEliminationChampion(bracket)).toBeNull();
    bracket = reportSingleEliminationResult(bracket, semi2.id, semi2.p2Id!);
    const final = bracket.rounds[1][0];
    expect([final.p1Id, final.p2Id]).toEqual([semi1.p1Id, semi2.p2Id]);
    expect(final.winnerId).toBeNull();
  });

  it('returns a new bracket so React state updates re-render', () => {
    const before = createSingleEliminationBracket(makePlayers(4));
    const m = before.rounds[0][0];
    const after = reportSingleEliminationResult(before, m.id, m.p1Id!);
    expect(after).not.toBe(before);
    expect(before.rounds[0][0].winnerId).toBeNull();
    expect(after.rounds[0][0].winnerId).toBe(m.p1Id);
  });

  it('still advances round-1 byes automatically', () => {
    const bracket = createSingleEliminationBracket(makePlayers(3));
    const bye = bracket.rounds[0].find((m) => !m.p1Id || !m.p2Id)!;
    expect(bye.winnerId).toBe(bye.p1Id ?? bye.p2Id);
    expect(singleEliminationChampion(bracket)).toBeNull();
  });
});

describe('Single elimination undo', () => {
  function semisPlayed() {
    let bracket = createSingleEliminationBracket(makePlayers(4));
    const [semi1, semi2] = bracket.rounds[0];
    bracket = reportSingleEliminationResult(bracket, semi1.id, semi1.p1Id!);
    bracket = reportSingleEliminationResult(bracket, semi2.id, semi2.p1Id!);
    return { bracket, semi1, semi2, final: bracket.rounds[1][0] };
  }

  it('clears the result and takes the winner back out of the next round', () => {
    const { bracket, semi1, semi2 } = semisPlayed();
    expect(canUndoSingleEliminationResult(bracket, semi1.id)).toBe(true);
    const undone = undoSingleEliminationResult(bracket, semi1.id);
    expect(undone).not.toBe(bracket);
    expect(undone.rounds[0][0].winnerId).toBeNull();
    expect(undone.rounds[1][0].p1Id).toBeNull();
    expect(undone.rounds[1][0].p2Id).toBe(semi2.p1Id);
    // The old bracket is untouched.
    expect(bracket.rounds[0][0].winnerId).toBe(semi1.p1Id);
  });

  it('lets the match be reported again with the other winner', () => {
    const { bracket, semi1 } = semisPlayed();
    const fixed = reportSingleEliminationResult(
      undoSingleEliminationResult(bracket, semi1.id),
      semi1.id,
      semi1.p2Id!,
    );
    expect(fixed.rounds[1][0].p1Id).toBe(semi1.p2Id);
  });

  it('refuses once the next match has been played', () => {
    const { bracket, semi1, final } = semisPlayed();
    const done = reportSingleEliminationResult(bracket, final.id, semi1.p1Id!);
    expect(canUndoSingleEliminationResult(done, semi1.id)).toBe(false);
    expect(undoSingleEliminationResult(done, semi1.id)).toBe(done);
  });

  it('can undo the final, which clears the champion', () => {
    const { bracket, semi1, final } = semisPlayed();
    const done = reportSingleEliminationResult(bracket, final.id, semi1.p1Id!);
    expect(canUndoSingleEliminationResult(done, final.id)).toBe(true);
    const undone = undoSingleEliminationResult(done, final.id);
    expect(singleEliminationChampion(undone)).toBeNull();
    expect(undone.rounds[1][0].p1Id).toBe(semi1.p1Id);
  });

  it('refuses byes and unplayed matches', () => {
    const bracket = createSingleEliminationBracket(makePlayers(3));
    const bye = bracket.rounds[0].find((m) => !m.p1Id || !m.p2Id)!;
    const real = bracket.rounds[0].find((m) => m.p1Id && m.p2Id)!;
    expect(canUndoSingleEliminationResult(bracket, bye.id)).toBe(false);
    expect(canUndoSingleEliminationResult(bracket, real.id)).toBe(false);
    expect(canUndoSingleEliminationResult(bracket, 'nope')).toBe(false);
  });
});

describe('Single elimination placings', () => {
  /** Plays every match out, the higher seed (lower id number) always winning. */
  function playOut(n: number) {
    const players = makePlayers(n);
    const seed = new Map(players.map((p, i) => [p.id, i]));
    let bracket = createSingleEliminationBracket(players);
    for (let r = 0; r < bracket.rounds.length; r++)
      for (const m of bracket.rounds[r])
        if (!m.winnerId && m.p1Id && m.p2Id)
          bracket = reportSingleEliminationResult(
            bracket,
            m.id,
            seed.get(m.p1Id)! < seed.get(m.p2Id)! ? m.p1Id : m.p2Id,
          );
    return { players, bracket };
  }

  it('has no champion until the final is reported', () => {
    const bracket = createSingleEliminationBracket(makePlayers(4));
    expect(singleEliminationChampion(bracket)).toBeNull();
    expect(
      singleEliminationPlacings(bracket).every((p) => p.place === null),
    ).toBe(true);
  });

  it('places players by the round they went out in', () => {
    const { players, bracket } = playOut(8);
    expect(singleEliminationChampion(bracket)).toBe(players[0].id);
    const places = singleEliminationPlacings(bracket).map((p) => p.place);
    expect(places).toEqual([1, 2, 3, 3, 5, 5, 5, 5]);
  });

  it('lists every player once, byes included', () => {
    const { players, bracket } = playOut(5);
    const placings = singleEliminationPlacings(bracket);
    expect(placings.map((p) => p.playerId).sort()).toEqual(
      players.map((p) => p.id).sort(),
    );
    expect(placings[0]).toEqual({ playerId: players[0].id, place: 1 });
    expect(placings.every((p) => p.place !== null)).toBe(true);
  });

  it('leaves players still alive in an unfinished bracket unplaced', () => {
    const players = makePlayers(4);
    let bracket = createSingleEliminationBracket(players);
    const first = bracket.rounds[0][0];
    bracket = reportSingleEliminationResult(bracket, first.id, first.p1Id!);
    const placings = singleEliminationPlacings(bracket);
    expect(placings.filter((p) => p.place !== null)).toEqual([
      { playerId: first.p2Id, place: 3 },
    ]);
  });
});

describe('Double elimination state updates', () => {
  it('returns a new bracket so React state updates re-render', () => {
    const before = createDoubleEliminationBracket(makePlayers(4));
    const m = before.wbRounds[0][0];
    const after = reportDoubleEliminationResult(before, m.id, m.p1Id!);
    expect(after).not.toBe(before);
    expect(before.wbRounds[0][0].winnerId).toBeNull();
  });
});

describe('Double elimination', () => {
  it.each([2, 4, 6, 8, 16])(
    'eliminates correctly and always produces a champion for n=%i',
    (n) => {
      const players = makePlayers(n);
      const ids = new Set(players.map((p) => p.id));
      let bracket = createDoubleEliminationBracket(players);

      function allMatches() {
        return [
          ...bracket.wbRounds.flat(),
          ...bracket.lbRounds.flatMap((r) => r.matches),
          bracket.grandFinal,
          bracket.grandFinalReset,
        ];
      }

      let safety = 0;
      while (safety++ < 200) {
        const pending = allMatches().filter(
          (m) =>
            !m.winnerId &&
            m.p1Id &&
            m.p2Id &&
            (m.id !== 'GF2' || bracket.grandFinalReset.active),
        );
        if (pending.length === 0) break;
        for (const m of pending) {
          const winner = Math.random() < 0.5 ? m.p1Id : m.p2Id;
          bracket = reportDoubleEliminationResult(bracket, m.id, winner!);
        }
      }

      const champion = bracket.grandFinalReset.active
        ? bracket.grandFinalReset.winnerId
        : bracket.grandFinal.winnerId;
      expect(champion).toBeTruthy();
      expect(ids.has(champion!)).toBe(true);

      const seatedCount = bracket.wbRounds[0].reduce(
        (sum, m) => sum + (m.p1Id ? 1 : 0) + (m.p2Id ? 1 : 0),
        0,
      );
      expect(seatedCount).toBe(n);
    },
  );
});

describe('Double elimination advancement', () => {
  type DEBracket = ReturnType<typeof createDoubleEliminationBracket>;

  function allMatches(b: DEBracket) {
    return [
      ...b.wbRounds.flat(),
      ...b.lbRounds.flatMap((r) => r.matches),
      b.grandFinal,
      ...(b.grandFinalReset.active ? [b.grandFinalReset] : []),
    ];
  }
  const byId = (b: DEBracket, id: string) =>
    allMatches(b).find((m) => m.id === id)!;
  const playable = (b: DEBracket) =>
    allMatches(b).filter((m) => !m.winnerId && m.p1Id && m.p2Id);

  /**
   * Reports one playable match at a time, in random order, until the bracket
   * is done. After every report, a match nobody reported may only have a
   * winner if it has a single player; and once the bracket is finished, that
   * empty slot must still be empty, i.e. it was a real bye rather than a
   * feeder that hadn't been played yet.
   */
  function playOneAtATime(n: number, pick: (ms: { id: string }[]) => number) {
    const players = makePlayers(n);
    let bracket = createDoubleEliminationBracket(players);
    const reported = new Set<string>();
    const walkovers = new Set<string>();

    const checkNothingAdvancedEarly = () => {
      for (const m of allMatches(bracket)) {
        if (!m.winnerId || reported.has(m.id)) continue;
        expect(
          [m.p1Id, m.p2Id].filter(Boolean),
          `${m.id} was decided without being reported`,
        ).toEqual([m.winnerId]);
        walkovers.add(m.id);
      }
    };

    checkNothingAdvancedEarly();
    for (let safety = 0; safety < 200; safety++) {
      const ms = playable(bracket);
      if (ms.length === 0) break;
      const m = ms[pick(ms)];
      const winner = Math.random() < 0.5 ? m.p1Id! : m.p2Id!;
      reported.add(m.id);
      bracket = reportDoubleEliminationResult(bracket, m.id, winner);
      checkNothingAdvancedEarly();
    }

    for (const id of walkovers) {
      const m = byId(bracket, id);
      expect(
        [m.p1Id, m.p2Id].filter(Boolean),
        `${id} turned out not to be a bye`,
      ).toHaveLength(1);
    }
    return { players, bracket, walkovers };
  }

  it('reproduction: one WB round-1 result decides nothing else (n=4)', () => {
    let bracket = createDoubleEliminationBracket(makePlayers(4));
    const first = bracket.wbRounds[0][0];
    expect([first.p1Id, first.p2Id]).toEqual(['p1', 'p4']);
    bracket = reportDoubleEliminationResult(bracket, first.id, 'p1');

    const wbFinal = bracket.wbRounds[1][0];
    expect([wbFinal.p1Id, wbFinal.p2Id, wbFinal.winnerId]).toEqual([
      'p1',
      null,
      null,
    ]);
    for (const m of bracket.lbRounds.flatMap((r) => r.matches))
      expect(m.winnerId).toBeNull();
    expect(bracket.grandFinal).toMatchObject({
      p1Id: null,
      p2Id: null,
      winnerId: null,
    });
    expect(doubleEliminationChampion(bracket)).toBeNull();
  });

  const orders: [string, (ms: { id: string }[]) => number][] = [
    ['first playable', () => 0],
    ['last playable', (ms) => ms.length - 1],
    ['random', (ms) => Math.floor(Math.random() * ms.length)],
  ];

  describe.each([3, 4, 5, 6, 8, 16])('n=%i', (n) => {
    it.each(orders)(
      'never advances a match early, reporting %s first',
      (_, pick) => {
        for (let rep = 0; rep < 20; rep++) {
          const { players, bracket, walkovers } = playOneAtATime(n, pick);
          // Byes only exist when the field isn't a power of two.
          if ((n & (n - 1)) === 0) expect(walkovers.size).toBe(0);
          else expect(walkovers.size).toBeGreaterThan(0);
          const champion = doubleEliminationChampion(bracket);
          expect(players.map((p) => p.id)).toContain(champion);
          expect(playable(bracket)).toHaveLength(0);
        }
      },
    );
  });

  it('passes round-1 byes through only where nobody can ever arrive (n=6)', () => {
    const bracket = createDoubleEliminationBracket(makePlayers(6));
    // Seeds 1 and 2 have byes; their WB round-1 matches have no loser, so
    // the LB round-1 slots they feed stay empty for good.
    const decided = allMatches(bracket)
      .filter((m) => m.winnerId)
      .map((m) => [m.id, m.winnerId]);
    expect(decided).toEqual([
      ['WB1-1', 'p1'],
      ['WB1-3', 'p2'],
    ]);
    // LB round 1 waits for the WB round-1 losers it is still owed.
    for (const m of bracket.lbRounds[0].matches) {
      expect(m.winnerId).toBeNull();
    }
  });

  it('sends the WB round-1 loser through an LB bye once it is known (n=6)', () => {
    let bracket = createDoubleEliminationBracket(makePlayers(6));
    const wb12 = byId(bracket, 'WB1-2'); // p4 vs p5
    expect([wb12.p1Id, wb12.p2Id]).toEqual(['p4', 'p5']);
    bracket = reportDoubleEliminationResult(bracket, 'WB1-2', 'p4');
    expect(byId(bracket, 'LB1-1')).toMatchObject({
      p1Id: null,
      p2Id: 'p5',
      winnerId: 'p5',
    });
    // …but its next match still waits for the WB round-2 loser.
    expect(byId(bracket, 'LB2-1')).toMatchObject({
      p1Id: 'p5',
      p2Id: null,
      winnerId: null,
    });
  });

  /** Plays every match but the grand final, higher seed always winning. */
  function upToGrandFinal(n: number) {
    const players = makePlayers(n);
    const seed = new Map(players.map((p, i) => [p.id, i]));
    let bracket = createDoubleEliminationBracket(players);
    for (let safety = 0; safety < 200; safety++) {
      const m = playable(bracket).find((x) => x.id !== 'GF');
      if (!m) break;
      bracket = reportDoubleEliminationResult(
        bracket,
        m.id,
        seed.get(m.p1Id!)! < seed.get(m.p2Id!)! ? m.p1Id! : m.p2Id!,
      );
    }
    return bracket;
  }

  it('crowns the WB champion straight away if they win the grand final', () => {
    let bracket = upToGrandFinal(4);
    expect(bracket.grandFinal).toMatchObject({ p1Id: 'p1', p2Id: 'p2' });
    expect(doubleEliminationChampion(bracket)).toBeNull();
    bracket = reportDoubleEliminationResult(bracket, 'GF', 'p1');
    expect(bracket.grandFinalReset.active).toBe(false);
    expect(doubleEliminationChampion(bracket)).toBe('p1');
  });

  it('plays a bracket reset when the LB champion wins the grand final', () => {
    let bracket = upToGrandFinal(8);
    expect(bracket.grandFinal).toMatchObject({ p1Id: 'p1', p2Id: 'p2' });
    bracket = reportDoubleEliminationResult(bracket, 'GF', 'p2');
    expect(bracket.grandFinalReset).toMatchObject({
      active: true,
      p1Id: 'p1',
      p2Id: 'p2',
      winnerId: null,
    });
    // Nobody is champion until the reset is played.
    expect(doubleEliminationChampion(bracket)).toBeNull();
    expect(
      doubleEliminationPlacings(bracket).filter((p) =>
        ['p1', 'p2'].includes(p.playerId),
      ),
    ).toEqual([
      { playerId: 'p1', place: null },
      { playerId: 'p2', place: null },
    ]);

    bracket = reportDoubleEliminationResult(bracket, 'GF2', 'p1');
    expect(doubleEliminationChampion(bracket)).toBe('p1');
    expect(doubleEliminationPlacings(bracket).slice(0, 2)).toEqual([
      { playerId: 'p1', place: 1 },
      { playerId: 'p2', place: 2 },
    ]);
  });

  it.each([
    [4, [1, 2, 3, 4]],
    [6, [1, 2, 3, 4, 5, 5]],
    [8, [1, 2, 3, 4, 5, 5, 7, 7]],
  ])('places every player of a finished n=%i bracket', (n, expected) => {
    let bracket = upToGrandFinal(n);
    bracket = reportDoubleEliminationResult(bracket, 'GF', 'p1');
    const placings = doubleEliminationPlacings(bracket);
    expect(placings.map((p) => p.place)).toEqual(expected);
    expect(placings.map((p) => p.playerId).sort()).toEqual(
      makePlayers(n)
        .map((p) => p.id)
        .sort(),
    );
  });

  it('leaves players still alive unplaced, without changing the bracket', () => {
    let bracket = createDoubleEliminationBracket(makePlayers(4));
    bracket = reportDoubleEliminationResult(bracket, 'WB1-1', 'p1');
    const before = JSON.stringify(bracket);
    expect(
      doubleEliminationPlacings(bracket).every((p) => p.place === null),
    ).toBe(true);
    expect(JSON.stringify(bracket)).toBe(before);
  });
});

describe('Round-robin schedule', () => {
  it.each([2, 3, 4, 5, 6, 7, 8])(
    'pairs every player against every other exactly once for n=%i',
    (n) => {
      const players = makePlayers(n);
      const { matches, roundCount } = generateRoundRobinSchedule(players);

      expect(roundCount).toBe(n % 2 === 0 ? n - 1 : n);

      const regular = matches.filter((m) => !m.isBye);
      const expectedPairs = new Set<string>();
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          expectedPairs.add([players[i].id, players[j].id].sort().join('|'));
        }
      }
      const actualPairs = new Set(
        regular.map((m) => [m.p1Id, m.p2Id!].sort().join('|')),
      );
      expect(actualPairs).toEqual(expectedPairs);
      expect(regular.length).toBe(expectedPairs.size);

      // No player appears twice within a round (as either side or the bye).
      const byRound = new Map<number, string[]>();
      matches.forEach((m) => {
        const ids = byRound.get(m.round) ?? [];
        ids.push(m.p1Id);
        if (m.p2Id) ids.push(m.p2Id);
        byRound.set(m.round, ids);
      });
      byRound.forEach((ids) => {
        expect(new Set(ids).size).toBe(ids.length);
      });

      if (n % 2 === 1) {
        const byeCounts: Record<string, number> = {};
        matches
          .filter((m) => m.isBye)
          .forEach((m) => {
            byeCounts[m.p1Id] = (byeCounts[m.p1Id] || 0) + 1;
          });
        players.forEach((p) => expect(byeCounts[p.id]).toBe(1));
      } else {
        expect(matches.some((m) => m.isBye)).toBe(false);
      }
    },
  );
});

/** One decided match: `winner` took it `for`-`against` in games. */
function w(
  winner: string,
  loser: string,
  round: number,
  gamesFor: number,
  gamesAgainst: number,
): SwissMatch {
  return {
    p1Id: winner,
    p2Id: loser,
    round,
    result: 'p1',
    p1Games: gamesFor,
    p2Games: gamesAgainst,
  };
}

describe('computeStandings league mode', () => {
  it('sorts by points, then game differential, then game win %', () => {
    // p1 beats p3 2-0, p2 beats p3 2-1 — p1 and p2 tied on points (3 each
    // from this match), p3 has 0. Tiebreak between p1/p2 is gameDiff.
    const players = makePlayers(3);
    const matches: SwissMatch[] = [
      {
        p1Id: 'p1',
        p2Id: 'p3',
        round: 1,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      {
        p1Id: 'p2',
        p2Id: 'p3',
        round: 1,
        result: 'p1',
        p1Games: 2,
        p2Games: 1,
      },
    ];
    const standings = computeStandings(players, matches, 'league');
    expect(standings[0].id).toBe('p1');
    expect(standings[1].id).toBe('p2');
    expect(standings[0].gameDiff).toBe(2);
    expect(standings[1].gameDiff).toBe(1);
    expect(standings[2].id).toBe('p3');
  });

  it('breaks a points/diff/GW% tie on head-to-head', () => {
    // Galih (p1) and Naufal (p2) both finish 1-1, each winning 2-0 and losing
    // 0-2, so points, differential and GW% are identical. Galih won the match
    // between them.
    const players = makePlayers(4);
    const matches: SwissMatch[] = [
      w('p1', 'p2', 1, 2, 0), // Galih beat Naufal 2-0
      w('p3', 'p1', 2, 2, 0), // Galih then lost 0-2
      w('p2', 'p4', 2, 2, 0), // Naufal beat someone else 2-0
    ];
    const standings = computeStandings(players, matches, 'league');
    const [galih, naufal] = ['p1', 'p2'].map((id) =>
      standings.find((r) => r.id === id)!,
    );

    expect(galih.points).toBe(naufal.points);
    expect(galih.gameDiff).toBe(naufal.gameDiff);
    expect(galih.gw).toBe(naufal.gw);
    expect(standings.indexOf(galih)).toBeLessThan(standings.indexOf(naufal));
    expect(galih.rank).toBeLessThan(naufal.rank);
    expect(galih.tiebreakNeeded).toBe(false);
  });

  it('shares a place, and skips the ones it fills, when nothing separates two players', () => {
    // Both undefeated, every win 2-0, and they have not met — the real
    // Kekartuan case. Points, differential and GW% are all exactly equal.
    const players = makePlayers(6);
    const matches: SwissMatch[] = [
      w('p1', 'p3', 1, 2, 0),
      w('p1', 'p4', 2, 2, 0),
      w('p2', 'p5', 1, 2, 0),
      w('p2', 'p6', 2, 2, 0),
      w('p3', 'p5', 3, 2, 0),
    ];
    const standings = computeStandings(players, matches, 'league');

    expect(standings.slice(0, 2).map((r) => r.rank)).toEqual([1, 1]);
    expect(standings.slice(0, 2).every((r) => r.tiebreakNeeded)).toBe(true);
    // Two players hold 1st, so the next player down is 3rd, not 2nd.
    expect(standings[2].rank).toBe(3);
    expect(standings[2].tiebreakNeeded).toBe(false);
  });

  it('cannot be reordered by roster position alone', () => {
    // Roster order used to decide a perfect tie outright. It still breaks the
    // final stalemate, but both players now share the place either way.
    const players = makePlayers(4);
    const matches: SwissMatch[] = [
      w('p1', 'p3', 1, 2, 0),
      w('p2', 'p4', 1, 2, 0),
    ];
    const asIs = computeStandings(players, matches, 'league');
    const flipped = computeStandings(
      [players[1], players[0], players[2], players[3]],
      matches,
      'league',
    );

    expect(asIs.slice(0, 2).map((r) => r.rank)).toEqual([1, 1]);
    expect(flipped.slice(0, 2).map((r) => r.rank)).toEqual([1, 1]);
  });

  it('lets the organizer settle a tie head-to-head cannot', () => {
    const players = makePlayers(4);
    const matches: SwissMatch[] = [
      w('p1', 'p3', 1, 2, 0),
      w('p2', 'p4', 1, 2, 0),
    ];

    const settled = computeStandings(players, matches, 'league', ['p2', 'p1']);
    expect(settled.slice(0, 2).map((r) => r.id)).toEqual(['p2', 'p1']);
    expect(settled.slice(0, 2).map((r) => r.rank)).toEqual([1, 2]);
    expect(settled.slice(0, 2).every((r) => r.manuallyOrdered)).toBe(true);
    expect(settled.slice(0, 2).some((r) => r.tiebreakNeeded)).toBe(false);
  });

  it('ignores an organizer ordering that would jump a player they finished behind', () => {
    // p1 leads on points. Naming p3 first must not lift them over p1 — a
    // manual order only ever separates players already level.
    const players = makePlayers(3);
    const matches: SwissMatch[] = [
      w('p1', 'p2', 1, 2, 0),
      w('p1', 'p3', 2, 2, 0),
    ];

    const standings = computeStandings(players, matches, 'league', [
      'p3',
      'p1',
    ]);
    expect(standings[0].id).toBe('p1');
    expect(standings[0].rank).toBe(1);
  });

  it('leaves a three-way head-to-head cycle sharing one place', () => {
    // p1 beat p2, p2 beat p3, p3 beat p1 — everyone 1-1 in the mini-league, so
    // head-to-head scores them equally and no result can rank them.
    const players = makePlayers(3);
    const matches: SwissMatch[] = [
      w('p1', 'p2', 1, 2, 1),
      w('p2', 'p3', 2, 2, 1),
      w('p3', 'p1', 3, 2, 1),
    ];
    const standings = computeStandings(players, matches, 'league');

    expect(standings.map((r) => r.rank)).toEqual([1, 1, 1]);
    expect(standings.every((r) => r.tiebreakNeeded)).toBe(true);
  });

  it('defaults to swiss ordering (omw-based) with no mode argument', () => {
    const players = makePlayers(3);
    const matches: SwissMatch[] = [
      {
        p1Id: 'p1',
        p2Id: 'p2',
        round: 1,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
    ];
    const withDefault = computeStandings(players, matches);
    const withSwiss = computeStandings(players, matches, 'swiss');
    expect(withDefault.map((r) => r.id)).toEqual(withSwiss.map((r) => r.id));
  });
});

describe('computeStandings Best of 1 mode', () => {
  /** Plays `rounds` Bo1 Swiss rounds with random winners and no draws. */
  function playBo1(n: number, rounds: number): SwissMatch[] {
    const players = makePlayers(n);
    const matches: SwissMatch[] = [];
    for (let r = 1; r <= rounds; r++) {
      const { pairings, byePlayerId } = generateSwissPairings(
        players,
        matches,
        r,
        'swiss-bo1',
      );
      pairings.forEach(({ p1Id, p2Id }) => {
        const p1Wins = Math.random() < 0.5;
        matches.push({
          p1Id,
          p2Id,
          round: r,
          result: p1Wins ? 'p1' : 'p2',
          p1Games: p1Wins ? 1 : 0,
          p2Games: p1Wins ? 0 : 1,
        });
      });
      if (byePlayerId)
        matches.push({ isBye: true, p1Id: byePlayerId, round: r });
    }
    return matches;
  }

  it('sets OOMW% to the average of the opponents OMW%', () => {
    const players = makePlayers(7);
    const rows = computeStandings(players, playBo1(7, 4), 'swiss-bo1');
    const omw = new Map(rows.map((r) => [r.id, r.omw]));
    rows.forEach((r) => {
      const expected =
        r.opponents.reduce((sum, o) => sum + omw.get(o.id)!, 0) /
        r.opponents.length;
      expect(r.oomw).toBeCloseTo(expected, 10);
    });
  });

  it.each([5, 8, 12])(
    'orders by points, then OMW%, then OOMW% for n=%i',
    (n) => {
      const players = makePlayers(n);
      const rows = computeStandings(players, playBo1(n, 4), 'swiss-bo1');
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1];
        const b = rows[i];
        // Same precision the engine compares at, so float noise reads as level.
        const key = (r: typeof a) =>
          [r.points, r.omw, r.oomw].map((v) => Math.round(v * 1e9));
        const [ka, kb] = [key(a), key(b)];
        const firstDiff = ka.findIndex((v, k) => v !== kb[k]);
        // Fully level rows fall through to head-to-head; otherwise the first
        // differing tiebreak must favour the row placed higher.
        if (firstDiff !== -1) {
          expect(ka[firstDiff]).toBeGreaterThan(kb[firstDiff]);
        }
      }
    },
  );

  it('does not let GW% separate players Best of 1 cannot tell apart', () => {
    // p1 and p2 each beat one opponent, with identical opposition. Their game
    // scores differ (a malformed 2-0 against a proper 1-0), which Best of 3
    // would rank on and Best of 1 must ignore.
    const players = makePlayers(4);
    const matches: SwissMatch[] = [
      {
        p1Id: 'p1',
        p2Id: 'p3',
        round: 1,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      {
        p1Id: 'p2',
        p2Id: 'p4',
        round: 1,
        result: 'p1',
        p1Games: 1,
        p2Games: 1,
      },
    ];
    const bo1 = computeStandings(players, matches, 'swiss-bo1');
    const top = bo1.filter((r) => r.id === 'p1' || r.id === 'p2');
    expect(top.map((r) => r.rank)).toEqual([1, 1]);
    expect(top.every((r) => r.tiebreakNeeded)).toBe(true);

    const bo3 = computeStandings(players, matches, 'swiss');
    expect(bo3[0].id).toBe('p1');
    expect(bo3[1].rank).toBe(2);
  });

  it('does not let float noise in OMW% decide a place', () => {
    // A real 18-player, 4-round event. 'f' and 'g' faced opponents with the
    // same match-win percentages (75, 50, 50, 33.3) in a different order, so
    // their OMW% sums land one ulp apart. They are level on OMW%, and 'f' has
    // the far better OOMW% (54.7 vs 45.3), so 'f' must place above 'g'.
    const ids = 'abcdefghijklmnopqr'.split('');
    const players: Player[] = ids.map((id) => ({ id, name: id }));
    // [round, winner, loser]
    const results: [number, string, string][] = [
      [1, 'l', 'r'],
      [1, 'f', 'h'],
      [1, 'i', 'b'],
      [1, 'j', 'c'],
      [1, 'q', 'g'],
      [1, 'm', 'e'],
      [1, 'k', 'o'],
      [1, 'n', 'p'],
      [1, 'd', 'a'],
      [2, 'd', 'f'],
      [2, 'i', 'j'],
      [2, 'l', 'k'],
      [2, 'n', 'm'],
      [2, 'q', 'a'],
      [2, 'b', 'c'],
      [2, 'e', 'g'],
      [2, 'o', 'h'],
      [2, 'r', 'p'],
      [3, 'i', 'l'],
      [3, 'd', 'n'],
      [3, 'k', 'q'],
      [3, 'p', 'g'],
      [3, 'j', 'f'],
      [3, 'b', 'm'],
      [3, 'o', 'a'],
      [3, 'c', 'h'],
      [3, 'e', 'r'],
      [4, 'i', 'd'],
      [4, 'b', 'l'],
      [4, 'k', 'j'],
      [4, 'o', 'n'],
      [4, 'm', 'f'],
      [4, 'c', 'r'],
      [4, 'q', 'e'],
      [4, 'g', 'h'],
      [4, 'p', 'a'],
    ];
    const matches: SwissMatch[] = results.map(([round, p1Id, p2Id]) => ({
      p1Id,
      p2Id,
      round,
      result: 'p1',
      p1Games: 1,
      p2Games: 0,
    }));
    const rows = computeStandings(players, matches, 'swiss-bo1');
    const f = rows.find((r) => r.id === 'f')!;
    const g = rows.find((r) => r.id === 'g')!;
    expect(f.points).toBe(g.points);
    expect(f.omw).toBeCloseTo(g.omw, 12);
    expect(f.oomw).toBeGreaterThan(g.oomw);
    expect(f.rank).toBeLessThan(g.rank);
    expect(f.tiebreakNeeded).toBe(false);
  });
});

describe('applyGameWin', () => {
  it('decides the match once a side reaches 2 game wins, straight games', () => {
    const match: SwissMatch = {
      p1Id: 'p1',
      p2Id: 'p2',
      round: 1,
      result: null,
      p1Games: 0,
      p2Games: 0,
    };
    let patch = applyGameWin(match, 'p1');
    expect(patch).toEqual({ p1Games: 1, p2Games: 0, result: null });
    patch = applyGameWin({ ...match, ...patch }, 'p1');
    expect(patch).toEqual({ p1Games: 2, p2Games: 0, result: 'p1' });
  });

  it('decides the match after a decider game', () => {
    let match: SwissMatch = {
      p1Id: 'p1',
      p2Id: 'p2',
      round: 1,
      result: null,
      p1Games: 0,
      p2Games: 0,
    };
    match = { ...match, ...applyGameWin(match, 'p1') };
    match = { ...match, ...applyGameWin(match, 'p2') };
    expect(match).toMatchObject({ p1Games: 1, p2Games: 1, result: null });
    const final = applyGameWin(match, 'p2');
    expect(final).toEqual({ p1Games: 1, p2Games: 2, result: 'p2' });
  });
});

describe('dropPlayer', () => {
  it('forfeits pending current- and future-round matches, leaves the rest untouched', () => {
    const players = makePlayers(4);
    const matches: SwissMatch[] = [
      // Already decided — untouched even though it involves p1.
      {
        p1Id: 'p1',
        p2Id: 'p2',
        round: 1,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      // A bye — untouched.
      { p1Id: 'p3', round: 1, isBye: true },
      // Pending match in a future round involving the dropped player.
      {
        p1Id: 'p1',
        p2Id: 'p3',
        round: 2,
        result: null,
        p1Games: 0,
        p2Games: 0,
      },
      // Pending match not involving the dropped player — untouched.
      {
        p1Id: 'p2',
        p2Id: 'p4',
        round: 2,
        result: null,
        p1Games: 0,
        p2Games: 0,
      },
    ];
    const { players: nextPlayers, matches: nextMatches } = dropPlayer(
      players,
      matches,
      'p1',
    );

    expect(nextPlayers.find((p) => p.id === 'p1')?.dropped).toBe(true);
    expect(nextMatches[0]).toEqual(matches[0]);
    expect(nextMatches[1]).toEqual(matches[1]);
    expect(nextMatches[2]).toMatchObject({
      result: 'p2',
      p1Games: 0,
      p2Games: 2,
      forfeited: true,
    });
    expect(nextMatches[3]).toEqual(matches[3]);
  });
  it('scores a Best of 1 forfeit 1-0', () => {
    const players = makePlayers(2);
    const matches: SwissMatch[] = [
      {
        p1Id: 'p1',
        p2Id: 'p2',
        round: 1,
        result: null,
        p1Games: 0,
        p2Games: 0,
      },
    ];
    const { matches: next } = dropPlayer(players, matches, 'p2', 1);
    expect(next[0]).toMatchObject({
      result: 'p1',
      p1Games: 1,
      p2Games: 0,
      forfeited: true,
    });
  });
});

describe('matchesThroughRound', () => {
  it('drops byes scheduled for rounds not yet reached, keeps everything else', () => {
    const matches: SwissMatch[] = [
      { p1Id: 'p1', round: 1, isBye: true },
      { p1Id: 'p2', round: 2, isBye: true },
      {
        p1Id: 'p3',
        p2Id: 'p4',
        round: 1,
        result: 'p1',
        p1Games: 2,
        p2Games: 0,
      },
      {
        p1Id: 'p3',
        p2Id: 'p5',
        round: 2,
        result: null,
        p1Games: 0,
        p2Games: 0,
      },
    ];
    const visible = matchesThroughRound(matches, 1);
    expect(visible).toEqual([matches[0], matches[2], matches[3]]);
  });

  it('keeps a forfeited match regardless of round, since a drop should score immediately', () => {
    const matches: SwissMatch[] = [
      {
        p1Id: 'p1',
        p2Id: 'p2',
        round: 4,
        result: 'p2',
        p1Games: 0,
        p2Games: 2,
        forfeited: true,
      },
    ];
    expect(matchesThroughRound(matches, 1)).toEqual(matches);
  });

  // Regression test: generateRoundRobinSchedule front-loads every round's
  // matches (including future byes) the moment the league starts. Without
  // filtering through matchesThroughRound first, computeStandings counted
  // every player's bye immediately — win #1 for everyone before a single
  // game was played.
  it('prevents a round-robin schedule from crediting future byes to standings', () => {
    const players = makePlayers(5);
    const { matches } = generateRoundRobinSchedule(players);

    const round1Visible = matchesThroughRound(matches, 1);
    const standings = computeStandings(players, round1Visible, 'league');

    // Nobody has played a match yet, so only the round-1 bye recipient
    // should have any points; everyone else must be at zero.
    const withPoints = standings.filter((s) => s.points > 0);
    expect(withPoints.length).toBeLessThanOrEqual(1);
  });
});

describe('Late entries', () => {
  /** Plays one Bo1 round from the pairer, p1 always winning. */
  function playRound(
    players: Player[],
    matches: SwissMatch[],
    round: number,
  ): { pairedIds: string[]; byePlayerId: string | null } {
    const { pairings, byePlayerId } = generateSwissPairings(
      players,
      matches,
      round,
      'swiss-bo1',
    );
    pairings.forEach(({ p1Id, p2Id }) =>
      matches.push({
        p1Id,
        p2Id,
        round,
        result: 'p1',
        p1Games: 1,
        p2Games: 0,
      }),
    );
    if (byePlayerId) matches.push({ isBye: true, p1Id: byePlayerId, round });
    return {
      pairedIds: pairings.flatMap((p) => [p.p1Id, p.p2Id]),
      byePlayerId,
    };
  }

  it('scores each missed round as a loss that counts towards MW%', () => {
    const late: Player = { id: 'late', name: 'Late', joinedRound: 3 };
    const players = [...makePlayers(1), late];
    const matches: SwissMatch[] = [
      {
        p1Id: 'late',
        p2Id: 'p1',
        round: 3,
        result: 'p1',
        p1Games: 1,
        p2Games: 0,
      },
    ];
    const row = computeStandings(players, matches, 'swiss-bo1').find(
      (r) => r.id === 'late',
    )!;
    expect(row.points).toBe(3);
    expect([row.wins, row.draws, row.losses]).toEqual([1, 0, 2]);
    expect(row.matchesPlayed).toBe(3);
    expect(row.mw).toBeCloseTo(1 / 3, 10);
    expect(row.lateRounds).toEqual([1, 2]);
    // The missed rounds have no opponent and no games behind them.
    expect(row.opponents).toHaveLength(1);
    expect(row.gw).toBe(1);
  });

  it('ranks a late 2-0 alongside an on-time 2-1, not above them', () => {
    const late: Player = { id: 'late', name: 'Late', joinedRound: 2 };
    const ontime = { id: 'ontime', name: 'On time' };
    const win = (p1Id: string, p2Id: string, round: number): SwissMatch => ({
      p1Id,
      p2Id,
      round,
      result: 'p1',
      p1Games: 1,
      p2Games: 0,
    });
    const rows = computeStandings(
      [late, ontime, ...makePlayers(4)],
      [
        win('p1', 'ontime', 1),
        win('p2', 'p3', 1),
        win('late', 'p4', 2),
        win('ontime', 'p3', 2),
        win('late', 'p2', 3),
        win('ontime', 'p4', 3),
      ],
      'swiss-bo1',
    );
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId.late.points).toBe(byId.ontime.points);
    expect(byId.late.mw).toBeCloseTo(byId.ontime.mw, 10);
  });

  it('leaves a player added mid-round out until their first round', () => {
    const players = makePlayers(4);
    const matches: SwissMatch[] = [];
    playRound(players, matches, 1);
    players.push({ id: 'late', name: 'Late', joinedRound: 3 });
    const { pairedIds, byePlayerId } = playRound(players, matches, 2);
    expect(pairedIds).not.toContain('late');
    expect(byePlayerId).toBeNull();
    const third = playRound(players, matches, 3);
    expect([...third.pairedIds, third.byePlayerId]).toContain('late');
  });

  it('never hands the bye to a player in their first round', () => {
    // Repeated because round 1 pairs at random.
    for (let trial = 0; trial < 50; trial++) {
      const players = makePlayers(4);
      const matches: SwissMatch[] = [];
      playRound(players, matches, 1);
      players.push({ id: 'late', name: 'Late', joinedRound: 2 });
      const { byePlayerId, pairedIds } = playRound(players, matches, 2);
      expect(byePlayerId).not.toBeNull();
      expect(byePlayerId).not.toBe('late');
      expect(pairedIds).toContain('late');
    }
  });

  it('still gives a late entry the bye when nobody else can take it', () => {
    const players: Player[] = [{ id: 'late', name: 'Late', joinedRound: 1 }];
    expect(generateSwissPairings(players, [], 1).byePlayerId).toBe('late');
  });

  it('pairs late entries without rematches across the rest of the event', () => {
    for (let trial = 0; trial < 50; trial++) {
      const players = makePlayers(7);
      const matches: SwissMatch[] = [];
      playRound(players, matches, 1);
      players.push({ id: 'l1', name: 'Late 1', joinedRound: 2 });
      playRound(players, matches, 2);
      players.push({ id: 'l2', name: 'Late 2', joinedRound: 3 });
      playRound(players, matches, 3);
      playRound(players, matches, 4);
      const seen = new Set<string>();
      matches
        .filter((m) => !m.isBye)
        .forEach((m) => {
          const key = [m.p1Id, m.p2Id].sort().join('-');
          expect(seen.has(key)).toBe(false);
          seen.add(key);
        });
    }
  });
});
