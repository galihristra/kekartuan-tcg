// ===================== Domain types =====================
export interface Player {
  id: string;
  name: string;
  seed?: number;
  dropped?: boolean;
  /** National dex id of the deck's namesake Pokémon, set by the organizer. */
  deckPokemon1?: string;
  deckPokemon2?: string;
  /** Set when this player was admitted from a self-registration; makes
   *  admitting the same registration twice a no-op. */
  registrationId?: string;
  /** The first Swiss round this player can be paired in. Set only for a
   *  player added after the event started; every round before it counts as a
   *  "late" match loss (no points, but counted towards MW%), the way an
   *  official event treats a late entry. */
  joinedRound?: number;
  /** False keeps this player's result in this event off the leaderboard and
   *  their stats (they asked to play for fun). Everyone else keeps their
   *  place. Absent means they count; read it through `playerCounts`. */
  countsTowardLeaderboard?: boolean;
}

/** `draw` and `double_loss` are what a match that runs out of time can end
 *  in: a draw gives both players a draw's point, a double loss gives both
 *  nothing and counts as a loss for each. */
export type MatchResult = 'p1' | 'p2' | 'draw' | 'double_loss';

/**
 * A Swiss-round match. Regular matches carry a `p2Id` and (once played) a
 * `result` plus game counts. Byes set `isBye` and omit `p2Id`.
 */
export interface SwissMatch {
  p1Id: string;
  p2Id?: string;
  round: number;
  result?: MatchResult | null;
  p1Games?: number;
  p2Games?: number;
  isBye?: boolean;
  /** Set when `result` was decided by a drop rather than being played out. */
  forfeited?: boolean;
}

/** Result of a match from one player's point of view. */
export type MatchOutcome = 'W' | 'D' | 'L';

export interface OpponentBreakdown {
  id: string;
  /** Swiss round this opponent was faced in. */
  round: number;
  /** Outcome from the perspective of the player this breakdown belongs to. */
  result: MatchOutcome;
  /** Games won in this match by the player this breakdown belongs to. */
  gamesFor: number;
  /** Games won in this match by the opponent. */
  gamesAgainst: number;
  /** Set when the match was decided by a drop rather than being played out. */
  forfeited?: boolean;
  /** Set when this loss was a double loss: the opponent lost it too. */
  doubleLoss?: boolean;
  mw: number;
  gw: number;
}

export interface StandingRow {
  id: string;
  name: string;
  points: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  mw: number;
  gw: number;
  omw: number;
  ogw: number;
  /** Opponents' average OMW% — Best of 1 Swiss's second tiebreak, standing in
   *  for the game-based ones a single game per match can't feed. */
  oomw: number;
  /** Games won minus games lost. League's primary tiebreak; harmless for Swiss. */
  gameDiff: number;
  opponents: OpponentBreakdown[];
  /** Rounds the player sat out with a bye (counted as a win, no opponent). */
  byeRounds: number[];
  /** Rounds played before this player joined, each scored as a match loss
   *  with no opponent and no games. */
  lateRounds: number[];
  /** Placing under standard competition ranking: players nothing separates
   *  share the higher place and the places they fill are skipped, so a tie for
   *  1st reads 1, 1, 3 — the way a sports table does it. */
  rank: number;
  /** No tiebreak could separate this player from someone sharing their rank.
   *  The organizer has to settle it (a playoff, a draw) before prizes. */
  tiebreakNeeded: boolean;
  /** This player's place inside an otherwise unbreakable tie was set by the
   *  organizer rather than by results. */
  manuallyOrdered: boolean;
  /** Identifies the set of players no tiebreak could separate from this one,
   *  or null when nothing is tied with them. It stays stable once an organizer
   *  orders the group, which is what lets them keep adjusting it — `rank` and
   *  `tiebreakNeeded` both stop marking the tie at that point. */
  tieGroup: number | null;
}

export interface SwissPairing {
  p1Id: string;
  p2Id: string;
}

export interface SwissPairingResult {
  pairings: SwissPairing[];
  byePlayerId: string | null;
}

/** Minimal shape shared by every bracket match that can auto-advance. */
interface AdvanceableMatch {
  p1Id: string | null;
  p2Id: string | null;
  winnerId: string | null;
}

export interface ElimMatch {
  id: string;
  round: number;
  p1Id: string | null;
  p2Id: string | null;
  winnerId: string | null;
}

export interface SingleEliminationBracket {
  size: number;
  totalRounds: number;
  rounds: ElimMatch[][];
}

export interface WBMatch {
  id: string;
  round: number;
  bracket: 'WB';
  p1Id: string | null;
  p2Id: string | null;
  winnerId: string | null;
}

export interface LBMatch {
  id: string;
  round: number;
  bracket: 'LB';
  type: 'minor' | 'major';
  wbLoserRound: number | null;
  p1Id: string | null;
  p2Id: string | null;
  winnerId: string | null;
}

export interface LBRound {
  type: 'minor' | 'major';
  wbLoserRound: number | null;
  matches: LBMatch[];
}

export interface GrandFinalMatch {
  id: string;
  p1Id: string | null;
  p2Id: string | null;
  winnerId: string | null;
  active?: boolean;
}

export interface DoubleEliminationBracket {
  size: number;
  R: number;
  wbRounds: WBMatch[][];
  lbRounds: LBRound[];
  grandFinal: GrandFinalMatch;
  grandFinalReset: GrandFinalMatch & { active: boolean };
}

// ===================== Utilities =====================
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function nextPowerOfTwo(n: number): number {
  return Math.pow(2, Math.ceil(Math.log2(Math.max(n, 1))));
}

// ===================== Standings (Swiss) =====================
const MATCH_POINTS = { win: 3, draw: 1, loss: 0 };
const MIN_PCT = 1 / 3;

interface PlayerStat {
  points: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  gamesWon: number;
  gamesPlayed: number;
  opponents: Omit<OpponentBreakdown, 'mw' | 'gw'>[];
  byeRounds: number[];
  lateRounds: number[];
}

/** Which tiebreakers an event ranks on. `swiss` is Best of 3; `swiss-bo1`
 *  plays one game per match, so GW%/OGW% would only echo MW%/OMW% and it
 *  breaks ties on opponents' opponents instead. */
export type StandingsMode = 'swiss' | 'swiss-bo1' | 'league';

/** Games per Swiss match, fixed when the event is set up. */
export type MatchFormat = 'bo1' | 'bo3';

function swissStandingsMode(format: MatchFormat): StandingsMode {
  return format === 'bo1' ? 'swiss-bo1' : 'swiss';
}

/**
 * The standings table for one event.
 *
 * `manualOrder` is the organizer's own ordering of players a tiebreak could
 * not separate, listed best-first. It is consulted only inside a tied group,
 * so it can settle a 2nd/3rd prize without letting anyone jump a player they
 * genuinely finished behind.
 */
function computeStandings(
  players: Player[],
  matches: SwissMatch[],
  mode: StandingsMode = 'swiss',
  manualOrder: string[] = [],
): StandingRow[] {
  const stats: Record<string, PlayerStat> = {};
  players.forEach((p) => {
    stats[p.id] = {
      points: 0,
      matchesPlayed: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      gamesWon: 0,
      gamesPlayed: 0,
      opponents: [],
      byeRounds: [],
      lateRounds: [],
    };
    // A late entry's missed rounds are losses: no points, but they still count
    // as matches, so a late 2-0 reads as the 2-1 it ranks alongside rather
    // than a perfect record. No games are added, so GW% and the game
    // difference only ever reflect games actually played.
    for (let r = 1; r < (p.joinedRound ?? 1); r++) {
      const s = stats[p.id];
      s.matchesPlayed += 1;
      s.losses += 1;
      s.lateRounds.push(r);
    }
  });

  matches.forEach((m) => {
    if (m.isBye) {
      const s = stats[m.p1Id];
      if (s) {
        s.points += MATCH_POINTS.win;
        s.matchesPlayed += 1;
        s.wins += 1;
        s.byeRounds.push(m.round);
      }
      return;
    }
    const { p2Id } = m;
    if (p2Id === undefined) return;
    const s1 = stats[m.p1Id],
      s2 = stats[p2Id];
    if (!s1 || !s2 || !m.result) return;
    s1.matchesPlayed += 1;
    s2.matchesPlayed += 1;
    const doubleLoss = m.result === 'double_loss';
    const outcome1: MatchOutcome = doubleLoss
      ? 'L'
      : m.result === 'p1'
        ? 'W'
        : m.result === 'p2'
          ? 'L'
          : 'D';
    const outcome2: MatchOutcome = doubleLoss
      ? 'L'
      : outcome1 === 'W'
        ? 'L'
        : outcome1 === 'L'
          ? 'W'
          : 'D';
    const p1Games = m.p1Games || 0;
    const p2Games = m.p2Games || 0;
    s1.opponents.push({
      id: p2Id,
      round: m.round,
      result: outcome1,
      gamesFor: p1Games,
      gamesAgainst: p2Games,
      forfeited: m.forfeited,
      ...(doubleLoss && { doubleLoss: true }),
    });
    s2.opponents.push({
      id: m.p1Id,
      round: m.round,
      result: outcome2,
      gamesFor: p2Games,
      gamesAgainst: p1Games,
      forfeited: m.forfeited,
      ...(doubleLoss && { doubleLoss: true }),
    });
    s1.gamesWon += p1Games;
    s2.gamesWon += p2Games;
    const totalGames = p1Games + p2Games;
    s1.gamesPlayed += totalGames;
    s2.gamesPlayed += totalGames;
    if (m.result === 'p1') {
      s1.points += MATCH_POINTS.win;
      s1.wins += 1;
      s2.losses += 1;
    } else if (m.result === 'p2') {
      s2.points += MATCH_POINTS.win;
      s2.wins += 1;
      s1.losses += 1;
    } else if (doubleLoss) {
      // Both take a loss's zero points, and the match still counts towards
      // each player's MW% as one they could have won.
      s1.losses += 1;
      s2.losses += 1;
    } else {
      s1.points += MATCH_POINTS.draw;
      s2.points += MATCH_POINTS.draw;
      s1.draws += 1;
      s2.draws += 1;
    }
  });

  const mw = (id: string): number => {
    const s = stats[id];
    if (!s || s.matchesPlayed === 0) return MIN_PCT;
    return Math.max(s.points / (s.matchesPlayed * MATCH_POINTS.win), MIN_PCT);
  };
  const gw = (id: string): number => {
    const s = stats[id];
    if (!s || s.gamesPlayed === 0) return MIN_PCT;
    return Math.max(s.gamesWon / s.gamesPlayed, MIN_PCT);
  };

  const rows: StandingRow[] = players.map((p) => {
    const s = stats[p.id];
    const opp = s.opponents;
    const omw = opp.length
      ? opp.reduce((sum, o) => sum + mw(o.id), 0) / opp.length
      : MIN_PCT;
    const ogw = opp.length
      ? opp.reduce((sum, o) => sum + gw(o.id), 0) / opp.length
      : MIN_PCT;
    return {
      id: p.id,
      name: p.name,
      points: s.points,
      matchesPlayed: s.matchesPlayed,
      wins: s.wins,
      draws: s.draws,
      losses: s.losses,
      mw: mw(p.id),
      gw: gw(p.id),
      omw,
      ogw,
      // Filled in below, once every player's OMW% exists.
      oomw: MIN_PCT,
      gameDiff: s.gamesWon - (s.gamesPlayed - s.gamesWon),
      opponents: opp.map((o) => ({
        ...o,
        mw: mw(o.id),
        gw: gw(o.id),
      })),
      byeRounds: s.byeRounds,
      lateRounds: s.lateRounds,
      // Stamped by `orderStandings` once every row exists to compare against.
      rank: 0,
      tiebreakNeeded: false,
      manuallyOrdered: false,
      tieGroup: null,
    };
  });

  const omwById = new Map(rows.map((r) => [r.id, r.omw]));
  rows.forEach((r) => {
    if (r.opponents.length === 0) return;
    r.oomw =
      r.opponents.reduce((sum, o) => sum + (omwById.get(o.id) ?? MIN_PCT), 0) /
      r.opponents.length;
  });

  return orderStandings(rows, mode, manualOrder);
}

/**
 * The values a format ranks on, most significant first. Two players level on
 * every one of them are tied as far as their results can show.
 *
 * A league is a full round-robin, so everyone faces the same field and
 * opponent strength carries no signal — it never reads OMW%/OGW%.
 */
function tiebreakKey(row: StandingRow, mode: StandingsMode): number[] {
  if (mode === 'league') return [row.points, row.gameDiff, row.gw];
  if (mode === 'swiss-bo1') return [row.points, row.omw, row.oomw];
  return [row.points, row.omw, row.gw, row.ogw];
}

/** Tiebreak percentages are averages of averages, and summing the same
 *  opponents in a different order can leave two equal values a few ulps apart
 *  (0.75 + 0.5 + 0.5 + 1/3 vs 1/3 + 0.75 + 0.5 + 0.5). Comparing at this
 *  precision keeps that noise from deciding a place, far below any real gap. */
const TIEBREAK_SCALE = 1e9;

function compareKeys(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    const x = Math.round(a[i] * TIEBREAK_SCALE);
    const y = Math.round(b[i] * TIEBREAK_SCALE);
    if (y !== x) return y - x;
  }
  return 0;
}

/**
 * Match points a player took from the others they are tied with and from
 * nobody else — the "mini-league" a sports table falls back on.
 *
 * A completed round-robin has every tied pair meeting exactly once, so this
 * usually settles it. Two cases it cannot settle, both left to the organizer:
 * a cycle (A beat B beat C beat A) scores everyone equally, and a tie that
 * shows up mid-league between players who have yet to be paired.
 */
function headToHeadPoints(row: StandingRow, group: Set<string>): number {
  return row.opponents.reduce((sum, o) => {
    if (!group.has(o.id)) return sum;
    if (o.result === 'W') return sum + MATCH_POINTS.win;
    if (o.result === 'D') return sum + MATCH_POINTS.draw;
    return sum;
  }, 0);
}

/**
 * Orders the table and stamps each row's place.
 *
 * Head-to-head is applied as a mini-league within each tied group rather than
 * as a pairwise comparison inside the sort: a cycle makes pairwise
 * head-to-head intransitive, and an intransitive comparator gives
 * `Array.prototype.sort` licence to return anything at all.
 *
 * `manualOrder` only ever separates players a tiebreak already failed to, so
 * it cannot lift anyone above someone they actually finished behind.
 */
function orderStandings(
  rows: StandingRow[],
  mode: StandingsMode,
  manualOrder: string[],
): StandingRow[] {
  const manualIndex = new Map(manualOrder.map((id, i) => [id, i]));
  const h2h = new Map<string, number>();

  rows.sort((a, b) => compareKeys(tiebreakKey(a, mode), tiebreakKey(b, mode)));

  // Resolve each run of rows that the format's own tiebreaks left level.
  const ordered: StandingRow[] = [];
  for (let i = 0; i < rows.length;) {
    const key = tiebreakKey(rows[i], mode);
    let j = i + 1;
    while (
      j < rows.length &&
      compareKeys(tiebreakKey(rows[j], mode), key) === 0
    ) {
      j++;
    }
    const group = rows.slice(i, j);
    if (group.length > 1) {
      const ids = new Set(group.map((r) => r.id));
      group.forEach((r) => h2h.set(r.id, headToHeadPoints(r, ids)));
      group.sort((a, b) => {
        const byHeadToHead = h2h.get(b.id)! - h2h.get(a.id)!;
        if (byHeadToHead !== 0) return byHeadToHead;
        const ma = manualIndex.get(a.id);
        const mb = manualIndex.get(b.id);
        // Only an ordering that covers both players says anything about which
        // of the two comes first.
        if (ma !== undefined && mb !== undefined) return ma - mb;
        return 0;
      });
    }
    ordered.push(...group);
    i = j;
  }

  // Standard competition ranking over what nothing could separate.
  const level = (a: StandingRow, b: StandingRow): boolean =>
    compareKeys(tiebreakKey(a, mode), tiebreakKey(b, mode)) === 0 &&
    (h2h.get(a.id) ?? 0) === (h2h.get(b.id) ?? 0);

  let tieGroup = 0;
  for (let i = 0; i < ordered.length;) {
    let j = i + 1;
    while (j < ordered.length && level(ordered[i], ordered[j])) j++;
    const place = ordered.slice(i, j);
    const tied = place.length > 1;
    const settledByOrganizer =
      tied && place.every((r) => manualIndex.has(r.id));
    place.forEach((r, k) => {
      // An organizer who ordered the whole group has decided the places, so
      // they stop sharing one and the table stops asking for a tiebreak.
      r.rank = settledByOrganizer ? i + k + 1 : i + 1;
      r.tiebreakNeeded = tied && !settledByOrganizer;
      r.manuallyOrdered = settledByOrganizer;
      r.tieGroup = tied ? tieGroup : null;
    });
    if (tied) tieGroup++;
    i = j;
  }

  return ordered;
}

// ===================== Swiss pairing =====================
function hasPlayed(matches: SwissMatch[], aId: string, bId: string): boolean {
  return matches.some(
    (m) =>
      !m.isBye &&
      ((m.p1Id === aId && m.p2Id === bId) ||
        (m.p1Id === bId && m.p2Id === aId)),
  );
}
function hadBye(matches: SwissMatch[], id: string): boolean {
  return matches.some((m) => !!m.isBye && m.p1Id === id);
}

/**
 * Backtracking search for a pairing of `pool` with no rematches. Tries
 * candidates in list order (closest in standings first) so the result stays
 * close to a straight top-down pairing, but backtracks instead of forcing a
 * rematch the moment a greedy choice dead-ends. `budget` bounds the search
 * so a pool with no valid solution (or a pathological one) fails fast
 * instead of hanging.
 */
function pairWithoutRematches(
  pool: Player[],
  matches: SwissMatch[],
  budget: { steps: number },
): SwissPairing[] | null {
  if (pool.length === 0) return [];
  if (budget.steps <= 0) return null;
  budget.steps--;

  const [p1, ...rest] = pool;
  for (let i = 0; i < rest.length; i++) {
    if (hasPlayed(matches, p1.id, rest[i].id)) continue;
    const remaining = [...rest.slice(0, i), ...rest.slice(i + 1)];
    const sub = pairWithoutRematches(remaining, matches, budget);
    if (sub) return [{ p1Id: p1.id, p2Id: rest[i].id }, ...sub];
    if (budget.steps <= 0) return null;
  }
  return null;
}

function generateSwissPairings(
  players: Player[],
  matches: SwissMatch[],
  roundNumber: number,
  mode: StandingsMode = 'swiss',
): SwissPairingResult {
  // A player added mid-round joins from the next one, so they can't be in
  // this round's pool yet.
  const active = players.filter(
    (p) => !p.dropped && (p.joinedRound ?? 1) <= roundNumber,
  );
  let order: Player[];
  if (roundNumber === 1) {
    order = shuffle(active);
  } else {
    const standings = computeStandings(active, matches, mode);
    order = standings.map((s) => active.find((p) => p.id === s.id)!);
  }

  const pool = [...order];
  let byePlayer: Player | null = null;
  if (pool.length % 2 === 1) {
    // The bye goes to the lowest-ranked player who hasn't had one — but not
    // to someone who has only just arrived. A late entry sits at the bottom of
    // the table, so without this they'd turn up and be told to sit out.
    const justJoined = (p: Player) => (p.joinedRound ?? 1) === roundNumber;
    const pick = (ok: (p: Player) => boolean) => {
      for (let i = pool.length - 1; i >= 0; i--) {
        if (ok(pool[i])) return pool.splice(i, 1)[0];
      }
      return null;
    };
    byePlayer =
      pick((p) => !hadBye(matches, p.id) && !justJoined(p)) ??
      pick((p) => !hadBye(matches, p.id)) ??
      pool.pop() ??
      null;
  }

  const found = pairWithoutRematches(pool, matches, { steps: 200_000 });
  let pairings: SwissPairing[];
  if (found) {
    pairings = found;
  } else {
    // No rematch-free pairing exists (or the search budget ran out on a huge
    // field) — fall back to a straight greedy pass so pairing always
    // terminates. This may force a rematch as a last resort.
    const unpaired = [...pool];
    pairings = [];
    while (unpaired.length > 0) {
      const p1 = unpaired.shift()!;
      let idx = unpaired.findIndex((p2) => !hasPlayed(matches, p1.id, p2.id));
      if (idx === -1) idx = 0;
      const p2 = unpaired.splice(idx, 1)[0];
      pairings.push({ p1Id: p1.id, p2Id: p2.id });
    }
  }

  return { pairings, byePlayerId: byePlayer ? byePlayer.id : null };
}

// ===================== League (round-robin) =====================

/**
 * Full round-robin schedule for every active player, generated once up
 * front (unlike Swiss, this doesn't depend on results as rounds are
 * played). Uses the standard circle/polygon method: fix one slot, rotate
 * the rest by one position each round. An odd player count is padded with
 * a `null` "ghost" opponent, which rotates through every real slot so byes
 * land on a different player each round.
 */
function generateRoundRobinSchedule(players: Player[]): {
  matches: SwissMatch[];
  roundCount: number;
} {
  const active = shuffle(players.filter((p) => !p.dropped));
  const arr: (string | null)[] = active.map((p) => p.id);
  if (arr.length % 2 === 1) arr.push(null);
  const n = arr.length;
  if (n < 2) return { matches: [], roundCount: 0 };
  const roundCount = n - 1;
  const half = n / 2;

  const matches: SwissMatch[] = [];
  const cur = [...arr];
  for (let round = 1; round <= roundCount; round++) {
    for (let i = 0; i < half; i++) {
      const a = cur[i];
      const b = cur[n - 1 - i];
      if (a === null || b === null) {
        const byeId = (a ?? b) as string;
        matches.push({ p1Id: byeId, round, isBye: true });
      } else {
        matches.push({
          p1Id: a,
          p2Id: b,
          round,
          result: null,
          p1Games: 0,
          p2Games: 0,
        });
      }
    }
    // Rotate everything but slot 0 by one position.
    const fixed = cur[0];
    const rest = cur.slice(1);
    rest.unshift(rest.pop()!);
    cur.splice(0, cur.length, fixed, ...rest);
  }

  return { matches, roundCount };
}

/** Records one game of a best-of-3 league match, auto-deciding the match once either side reaches 2 game wins. */
function applyGameWin(
  match: SwissMatch,
  winner: 'p1' | 'p2',
): Partial<SwissMatch> {
  const p1Games = (match.p1Games ?? 0) + (winner === 'p1' ? 1 : 0);
  const p2Games = (match.p2Games ?? 0) + (winner === 'p2' ? 1 : 0);
  const result: MatchResult | null =
    p1Games >= 2 ? 'p1' : p2Games >= 2 ? 'p2' : null;
  return { p1Games, p2Games, result };
}

/**
 * Marks a player dropped and forfeits every not-yet-decided match of
 * theirs — for a league this reaches into future rounds too, since the
 * whole schedule already exists as rows; for Swiss it only ever touches the
 * current round's pending match, since later rounds aren't generated yet
 * (the pairer already excludes dropped players from those).
 *
 * `winGames` is the forfeit's game score: 2 for Best of 3, 1 for Best of 1.
 */
function dropPlayer(
  players: Player[],
  matches: SwissMatch[],
  playerId: string,
  winGames = 2,
): { players: Player[]; matches: SwissMatch[] } {
  const nextPlayers = players.map((p) =>
    p.id === playerId ? { ...p, dropped: true } : p,
  );
  const nextMatches = matches.map((m) => {
    if (m.isBye || m.result) return m;
    if (m.p1Id !== playerId && m.p2Id !== playerId) return m;
    if (!m.p2Id) return m;
    const winner: MatchResult = m.p1Id === playerId ? 'p2' : 'p1';
    return {
      ...m,
      result: winner,
      p1Games: winner === 'p1' ? winGames : 0,
      p2Games: winner === 'p2' ? winGames : 0,
      forfeited: true,
    };
  });
  return { players: nextPlayers, matches: nextMatches };
}

/**
 * Matches that have actually happened by `round`. A league's schedule is
 * generated for every round up front, including byes for rounds that
 * haven't been reached yet — and a bye counts as a win the moment it's in
 * the array (unlike a regular match, which is naturally gated on having a
 * `result`), so an unreached bye must be filtered out before computing
 * standings or it scores early. Decided matches (played or forfeited) keep
 * counting regardless of round, since a drop should score immediately.
 */
function matchesThroughRound(
  matches: SwissMatch[],
  round: number,
): SwissMatch[] {
  return matches.filter((m) => !m.isBye || m.round <= round);
}

// ===================== Single elimination =====================
function generateSeedOrder(size: number): number[] {
  let seeds = [1, 2];
  while (seeds.length < size) {
    const s2 = seeds.length * 2;
    const next: number[] = [];
    seeds.forEach((s) => {
      next.push(s);
      next.push(s2 + 1 - s);
    });
    seeds = next;
  }
  return seeds;
}

function maybeAutoAdvance(m: AdvanceableMatch): void {
  if (m.winnerId) return;
  const a = m.p1Id,
    b = m.p2Id;
  if (a && !b) m.winnerId = a;
  else if (b && !a) m.winnerId = b;
}

function createSingleEliminationBracket(
  players: Player[],
): SingleEliminationBracket {
  const size = nextPowerOfTwo(players.length);
  const seedOrder = generateSeedOrder(size);
  const slots: (Player | null)[] = seedOrder.map(
    (seedNum) => players[seedNum - 1] || null,
  );
  const totalRounds = Math.log2(size);
  let matchId = 1;
  const rounds: ElimMatch[][] = [];

  const round1: ElimMatch[] = [];
  for (let i = 0; i < slots.length; i += 2) {
    const a = slots[i],
      b = slots[i + 1];
    round1.push({
      id: `m${matchId++}`,
      round: 1,
      p1Id: a ? a.id : null,
      p2Id: b ? b.id : null,
      winnerId: null,
    });
  }
  rounds.push(round1);

  for (let r = 2; r <= totalRounds; r++) {
    const count = rounds[r - 2].length / 2;
    const rm: ElimMatch[] = [];
    for (let i = 0; i < count; i++)
      rm.push({
        id: `m${matchId++}`,
        round: r,
        p1Id: null,
        p2Id: null,
        winnerId: null,
      });
    rounds.push(rm);
  }

  const bracket: SingleEliminationBracket = { size, totalRounds, rounds };
  propagateSingleElim(bracket);
  return bracket;
}

function propagateSingleElim(bracket: SingleEliminationBracket): void {
  for (let r = 0; r < bracket.rounds.length; r++) {
    // Byes only exist in round 1: the field is padded to a power of two there,
    // and every round-1 match has at least one real player. An empty slot in a
    // later round just means its feeder match hasn't been played yet, so
    // auto-advancing there would hand the other player a free win.
    if (r === 0) bracket.rounds[r].forEach((m) => maybeAutoAdvance(m));
    if (r < bracket.rounds.length - 1) {
      bracket.rounds[r].forEach((m, i) => {
        if (m.winnerId) {
          const nm = bracket.rounds[r + 1][Math.floor(i / 2)];
          nm[i % 2 === 0 ? 'p1Id' : 'p2Id'] = m.winnerId;
        }
      });
    }
  }
}

/** The bracket's winner, once the final has been decided. */
function singleEliminationChampion(
  bracket: SingleEliminationBracket,
): string | null {
  const final = bracket.rounds[bracket.rounds.length - 1]?.[0];
  return final?.winnerId ?? null;
}

export interface ElimPlacing {
  playerId: string;
  /** 1 for the champion, 2 for the runner-up, then shared places by the round
   *  a player went out in (both semifinal losers are 3rd, quarterfinal losers
   *  5th, …). `null` while the player is still alive in an unfinished bracket. */
  place: number | null;
}

/** Final placings read straight off the bracket: an elimination event has no
 *  match points, so how far a player got is their result. */
function singleEliminationPlacings(
  bracket: SingleEliminationBracket,
): ElimPlacing[] {
  const R = bracket.totalRounds;
  const placeOf = new Map<string, number | null>();
  for (const round of bracket.rounds) {
    for (const m of round) {
      for (const id of [m.p1Id, m.p2Id]) {
        if (id && !placeOf.has(id)) placeOf.set(id, null);
      }
      if (m.winnerId && m.p1Id && m.p2Id) {
        const loser = m.winnerId === m.p1Id ? m.p2Id : m.p1Id;
        placeOf.set(loser, Math.pow(2, R - m.round) + 1);
      }
    }
  }
  const champion = singleEliminationChampion(bracket);
  if (champion) placeOf.set(champion, 1);
  return [...placeOf]
    .map(([playerId, place]) => ({ playerId, place }))
    .sort(
      (a, b) =>
        (a.place ?? Number.POSITIVE_INFINITY) -
        (b.place ?? Number.POSITIVE_INFINITY),
    );
}

// Returns a new bracket rather than editing the one passed in: React state
// setters bail out on an unchanged reference, so an in-place edit would never
// re-render the bracket after a result is reported.
function reportSingleEliminationResult(
  current: SingleEliminationBracket,
  matchId: string,
  winnerId: string,
): SingleEliminationBracket {
  const bracket = structuredClone(current);
  for (const round of bracket.rounds) {
    const m = round.find((x) => x.id === matchId);
    if (m) {
      m.winnerId = winnerId;
      break;
    }
  }
  propagateSingleElim(bracket);
  return bracket;
}

/** Where a match sits in the bracket, plus the match its winner moves on to
 *  (null for the final). */
function locateSingleElimMatch(
  bracket: SingleEliminationBracket,
  matchId: string,
) {
  for (let r = 0; r < bracket.rounds.length; r++) {
    const i = bracket.rounds[r].findIndex((x) => x.id === matchId);
    if (i !== -1)
      return {
        r,
        i,
        match: bracket.rounds[r][i],
        next: bracket.rounds[r + 1]?.[Math.floor(i / 2)] ?? null,
      };
  }
  return null;
}

/** A result can be taken back while it hasn't been built on: the winner's
 *  next match is still unplayed. Byes are decided by the draw, not reported,
 *  so they can't be undone. */
function canUndoSingleEliminationResult(
  bracket: SingleEliminationBracket,
  matchId: string,
): boolean {
  const loc = locateSingleElimMatch(bracket, matchId);
  if (!loc) return false;
  const { match, next } = loc;
  return !!match.winnerId && !!match.p1Id && !!match.p2Id && !next?.winnerId;
}

/** Clears a reported result and takes the winner back out of the next round. */
function undoSingleEliminationResult(
  bracket: SingleEliminationBracket,
  matchId: string,
): SingleEliminationBracket {
  if (!canUndoSingleEliminationResult(bracket, matchId)) return bracket;
  const next = structuredClone(bracket);
  const loc = locateSingleElimMatch(next, matchId)!;
  loc.match.winnerId = null;
  if (loc.next) loc.next[loc.i % 2 === 0 ? 'p1Id' : 'p2Id'] = null;
  return next;
}

// ===================== Double elimination =====================
function createDoubleEliminationBracket(
  players: Player[],
): DoubleEliminationBracket {
  const size = nextPowerOfTwo(players.length);
  const R = Math.log2(size);
  const seedOrder = generateSeedOrder(size);
  const slots: (Player | null)[] = seedOrder.map((s) => players[s - 1] || null);

  const wbRounds: WBMatch[][] = [];
  const round1: WBMatch[] = [];
  for (let i = 0; i < slots.length; i += 2) {
    const a = slots[i],
      b = slots[i + 1];
    round1.push({
      id: `WB1-${i / 2 + 1}`,
      round: 1,
      bracket: 'WB',
      p1Id: a ? a.id : null,
      p2Id: b ? b.id : null,
      winnerId: null,
    });
  }
  wbRounds.push(round1);
  for (let r = 2; r <= R; r++) {
    const count = wbRounds[r - 2].length / 2;
    const rm: WBMatch[] = [];
    for (let i = 0; i < count; i++)
      rm.push({
        id: `WB${r}-${i + 1}`,
        round: r,
        bracket: 'WB',
        p1Id: null,
        p2Id: null,
        winnerId: null,
      });
    wbRounds.push(rm);
  }

  const lbRounds: LBRound[] = [];
  let holdingSize = 0;
  for (let k = 1; k <= R; k++) {
    const LkSize = size / Math.pow(2, k);
    if (holdingSize === 0) {
      const count = LkSize / 2;
      const matches: LBMatch[] = [];
      for (let i = 0; i < count; i++)
        matches.push({
          id: `LB${lbRounds.length + 1}-${i + 1}`,
          round: lbRounds.length + 1,
          bracket: 'LB',
          type: 'minor',
          wbLoserRound: k,
          p1Id: null,
          p2Id: null,
          winnerId: null,
        });
      lbRounds.push({ type: 'minor', wbLoserRound: k, matches });
      holdingSize = count;
    } else {
      const matches: LBMatch[] = [];
      for (let i = 0; i < holdingSize; i++)
        matches.push({
          id: `LB${lbRounds.length + 1}-${i + 1}`,
          round: lbRounds.length + 1,
          bracket: 'LB',
          type: 'major',
          wbLoserRound: k,
          p1Id: null,
          p2Id: null,
          winnerId: null,
        });
      lbRounds.push({ type: 'major', wbLoserRound: k, matches });
      const winnersSize = holdingSize;
      if (k < R) {
        const count2 = winnersSize / 2;
        const matches2: LBMatch[] = [];
        for (let i = 0; i < count2; i++)
          matches2.push({
            id: `LB${lbRounds.length + 1}-${i + 1}`,
            round: lbRounds.length + 1,
            bracket: 'LB',
            type: 'minor',
            wbLoserRound: null,
            p1Id: null,
            p2Id: null,
            winnerId: null,
          });
        lbRounds.push({ type: 'minor', wbLoserRound: null, matches: matches2 });
        holdingSize = count2;
      } else {
        holdingSize = winnersSize;
      }
    }
  }

  const grandFinal: GrandFinalMatch = {
    id: 'GF',
    p1Id: null,
    p2Id: null,
    winnerId: null,
  };
  const grandFinalReset: GrandFinalMatch & { active: boolean } = {
    id: 'GF2',
    p1Id: null,
    p2Id: null,
    winnerId: null,
    active: false,
  };

  const bracket: DoubleEliminationBracket = {
    size,
    R,
    wbRounds,
    lbRounds,
    grandFinal,
    grandFinalReset,
  };
  settleDoubleElim(bracket);
  return bracket;
}

/** Where a double-elim slot gets its player from. */
type DESource =
  | { kind: 'fixed' }
  | { kind: 'none' }
  | { kind: 'winner'; of: AdvanceableMatch }
  | { kind: 'loser'; of: AdvanceableMatch };

interface DEWire {
  match: AdvanceableMatch & { id: string };
  sources: [DESource, DESource];
  /** Index into `lbRounds`, for losers'-bracket matches. */
  lbRound?: number;
}

/** What a match will hand on to the slots it feeds: a player id once known,
 *  `undefined` while it's still pending, or `null` if it can never produce
 *  one (a bye has no loser; a match with two empty slots has no winner). */
type DEFeed = string | null | undefined;

/**
 * Every match in the bracket with the sources of its two slots, in an order
 * where each match comes after every match that feeds it. Mirrors the layout
 * built by `createDoubleEliminationBracket`.
 */
function doubleElimWiring(bracket: DoubleEliminationBracket): {
  wires: DEWire[];
  lbChampion: DESource;
} {
  const { wbRounds, lbRounds } = bracket;
  const wires: DEWire[] = [];
  const winnerOf = (m: AdvanceableMatch | undefined): DESource =>
    m ? { kind: 'winner', of: m } : { kind: 'none' };
  const loserOf = (m: AdvanceableMatch | undefined): DESource =>
    m ? { kind: 'loser', of: m } : { kind: 'none' };

  wbRounds.forEach((round, r) =>
    round.forEach((m, i) =>
      wires.push({
        match: m,
        sources:
          r === 0
            ? [{ kind: 'fixed' }, { kind: 'fixed' }]
            : [
                winnerOf(wbRounds[r - 1][2 * i]),
                winnerOf(wbRounds[r - 1][2 * i + 1]),
              ],
      }),
    ),
  );

  let holding: DESource[] | null = null;
  let lbIdx = 0;
  const addLbRound = (sourcesOf: (i: number) => [DESource, DESource]) => {
    const idx = lbIdx++;
    const matches = lbRounds[idx].matches;
    matches.forEach((m, i) =>
      wires.push({ match: m, sources: sourcesOf(i), lbRound: idx }),
    );
    return matches.map((m) => winnerOf(m));
  };
  for (let k = 1; k <= wbRounds.length; k++) {
    const wbLosers = wbRounds[k - 1];
    if (holding === null) {
      // First losers' round: round-1 losers play each other.
      holding = addLbRound((i) => [
        loserOf(wbLosers[2 * i]),
        loserOf(wbLosers[2 * i + 1]),
      ]);
    } else {
      // Major round: losers'-bracket survivors meet this round's WB losers.
      const held: DESource[] = holding;
      const winners = addLbRound((i) => [
        held[i] ?? { kind: 'none' },
        loserOf(wbLosers[i]),
      ]);
      // Minor round: those winners play each other (none after the WB final).
      holding =
        k < wbRounds.length
          ? addLbRound((i) => [
              winners[2 * i] ?? { kind: 'none' },
              winners[2 * i + 1] ?? { kind: 'none' },
            ])
          : winners;
    }
  }
  return { wires, lbChampion: holding?.[0] ?? { kind: 'none' } };
}

/**
 * Fills every slot from its feeder and returns what each match hands on.
 * A match is only awarded without being played when one slot has a player
 * and the other can never get one — never because the feeder of that slot
 * simply hasn't been reported yet.
 */
function settleDoubleElim(bracket: DoubleEliminationBracket): {
  wires: DEWire[];
  outcome: Map<AdvanceableMatch, { winner: DEFeed; loser: DEFeed }>;
} {
  const { wbRounds, grandFinal, grandFinalReset } = bracket;
  const { wires, lbChampion } = doubleElimWiring(bracket);
  const outcome = new Map<
    AdvanceableMatch,
    { winner: DEFeed; loser: DEFeed }
  >();
  const feed = (src: DESource, fixed: string | null): DEFeed => {
    switch (src.kind) {
      case 'fixed':
        return fixed;
      case 'none':
        return null;
      case 'winner':
        return outcome.get(src.of)!.winner;
      case 'loser':
        return outcome.get(src.of)!.loser;
    }
  };
  const settle = (m: AdvanceableMatch, a: DEFeed, b: DEFeed) => {
    m.p1Id = a ?? null;
    m.p2Id = b ?? null;
    if (!m.winnerId) {
      if (a && b === null) m.winnerId = a;
      else if (b && a === null) m.winnerId = b;
    }
    const winner: DEFeed =
      m.winnerId ?? (a === null && b === null ? null : undefined);
    const loser: DEFeed = m.winnerId
      ? a && b
        ? m.winnerId === a
          ? b
          : a
        : null
      : a === null || b === null
        ? null
        : undefined;
    outcome.set(m, { winner, loser });
  };

  for (const { match, sources } of wires) {
    settle(match, feed(sources[0], match.p1Id), feed(sources[1], match.p2Id));
  }

  const wbFinal = wbRounds[wbRounds.length - 1]?.[0];
  settle(
    grandFinal,
    wbFinal ? outcome.get(wbFinal)!.winner : null,
    feed(lbChampion, null),
  );

  // The losers'-bracket champion forces a decider by beating the WB champion,
  // who until then hadn't lost.
  if (
    grandFinal.winnerId &&
    grandFinal.p1Id &&
    grandFinal.p2Id &&
    grandFinal.winnerId === grandFinal.p2Id
  ) {
    grandFinalReset.active = true;
    grandFinalReset.p1Id = grandFinal.p1Id;
    grandFinalReset.p2Id = grandFinal.p2Id;
  } else {
    grandFinalReset.active = false;
    grandFinalReset.p1Id = null;
    grandFinalReset.p2Id = null;
    grandFinalReset.winnerId = null;
  }
  return { wires, outcome };
}

/** The event's winner: the grand final's, or the reset's once it's needed. */
function doubleEliminationChampion(
  bracket: DoubleEliminationBracket,
): string | null {
  const final = bracket.grandFinalReset.active
    ? bracket.grandFinalReset
    : bracket.grandFinal;
  return final.winnerId ?? null;
}

/** Final placings read off the bracket. 1st and 2nd come from the grand final
 *  (or its reset); everyone else places by the losers'-bracket round they went
 *  out in, sharing a place with the others knocked out in that round (the LB
 *  final's loser is 3rd, the LB semifinal's 4th, and so on). */
function doubleEliminationPlacings(
  bracket: DoubleEliminationBracket,
): ElimPlacing[] {
  // Settle a copy, so reading placings never rewrites the caller's bracket.
  const copy = structuredClone(bracket);
  const { wires, outcome } = settleDoubleElim(copy);

  // How many players each losers' round will knock out, byes excluded.
  const eliminations = copy.lbRounds.map(() => 0);
  for (const w of wires) {
    if (w.lbRound !== undefined && outcome.get(w.match)!.loser !== null)
      eliminations[w.lbRound]++;
  }
  const placeAfterLbRound = (idx: number) =>
    3 + eliminations.slice(idx + 1).reduce((s, n) => s + n, 0);

  const placeOf = new Map<string, number | null>();
  for (const m of copy.wbRounds[0] ?? [])
    for (const id of [m.p1Id, m.p2Id]) if (id) placeOf.set(id, null);
  for (const w of wires) {
    const loser = outcome.get(w.match)!.loser;
    if (w.lbRound !== undefined && loser)
      placeOf.set(loser, placeAfterLbRound(w.lbRound));
  }
  const champion = doubleEliminationChampion(copy);
  if (champion) {
    const final = copy.grandFinalReset.active
      ? copy.grandFinalReset
      : copy.grandFinal;
    const runnerUp = final.p1Id === champion ? final.p2Id : final.p1Id;
    placeOf.set(champion, 1);
    if (runnerUp) placeOf.set(runnerUp, 2);
  }
  return [...placeOf]
    .map(([playerId, place]) => ({ playerId, place }))
    .sort(
      (a, b) =>
        (a.place ?? Number.POSITIVE_INFINITY) -
        (b.place ?? Number.POSITIVE_INFINITY),
    );
}

// Returns a new bracket for the same reason as the single-elim version.
function reportDoubleEliminationResult(
  current: DoubleEliminationBracket,
  matchId: string,
  winnerId: string,
): DoubleEliminationBracket {
  const bracket = structuredClone(current);
  const all: (WBMatch | LBMatch | GrandFinalMatch)[] = [
    ...bracket.wbRounds.flat(),
    ...bracket.lbRounds.flatMap((r) => r.matches),
    bracket.grandFinal,
    bracket.grandFinalReset,
  ];
  const m = all.find((x) => x.id === matchId);
  if (m) m.winnerId = winnerId;
  settleDoubleElim(bracket);
  return bracket;
}

export {
  computeStandings,
  swissStandingsMode,
  generateSwissPairings,
  generateRoundRobinSchedule,
  applyGameWin,
  dropPlayer,
  matchesThroughRound,
  generateSeedOrder,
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
};
