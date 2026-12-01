import {
  computeStandings,
  doubleEliminationPlacings,
  matchesThroughRound,
  singleEliminationPlacings,
  swissStandingsMode,
} from '../engine/tournament';
import type {
  DoubleEliminationBracket,
  Player,
  SingleEliminationBracket,
} from '../engine/tournament';
import { matchFormatOf } from './eventStore';
import { ordinal } from './playerResult';
import type { ArchivedEventSummary, EventState } from './eventStore';

/**
 * How many leaderboard points one event is worth, by where a player finished.
 * Everything the ranking depends on lives here, so tuning the system is a
 * one-line change.
 */
export const LEADERBOARD_SCORING = {
  /** Points for an exact place. Shared places (a tie for 1st, both losing
   *  semifinalists of a bracket) each earn the place's full points. */
  placePoints: { 1: 10, 2: 7, 3: 5 } as Record<number, number>,
  /** Places from 4th down to `topCutSize` earn `topCutPoints`… */
  topCutSize: 8,
  topCutPoints: 2,
  /** …but only in an event bigger than the cut. In a 7-player event everyone
   *  is "top 8", which would make the bonus a second participation point. */
  topCutNeedsBiggerField: true,
  /** Everyone who played gets this much, wherever they finished. */
  participationPoints: 1,
} as const;

/** One player's finish in one finished event. */
export interface EventFinish {
  player: Player;
  /** 1 for the winner. Null only if a bracket somehow never settled them. */
  place: number | null;
  /** Matches won, counted the way the event shows them: a Swiss bye is a win
   *  in the W-D-L record, a bracket bye isn't a match at all. */
  wins: number;
}

/** Leaderboard points for finishing `place` in an event of `fieldSize`. */
export function placementPoints(
  place: number | null,
  fieldSize: number,
): number {
  const scoring = LEADERBOARD_SCORING;
  if (place === null) return scoring.participationPoints;
  const exact = scoring.placePoints[place];
  if (exact !== undefined) return exact;
  const cutApplies =
    !scoring.topCutNeedsBiggerField || fieldSize > scoring.topCutSize;
  if (cutApplies && place <= scoring.topCutSize) return scoring.topCutPoints;
  return scoring.participationPoints;
}

function singleElimWins(
  bracket: SingleEliminationBracket,
): Map<string, number> {
  const wins = new Map<string, number>();
  for (const round of bracket.rounds) {
    for (const m of round) {
      if (m.winnerId && m.p1Id && m.p2Id) {
        wins.set(m.winnerId, (wins.get(m.winnerId) ?? 0) + 1);
      }
    }
  }
  return wins;
}

function doubleElimWins(
  bracket: DoubleEliminationBracket,
): Map<string, number> {
  const matches = [
    ...bracket.wbRounds.flat(),
    ...bracket.lbRounds.flatMap((r) => r.matches),
    bracket.grandFinal,
  ];
  if (bracket.grandFinalReset.active) matches.push(bracket.grandFinalReset);
  const wins = new Map<string, number>();
  for (const m of matches) {
    if (m.winnerId && m.p1Id && m.p2Id) {
      wins.set(m.winnerId, (wins.get(m.winnerId) ?? 0) + 1);
    }
  }
  return wins;
}

/** Where everyone finished in one event, or null when it doesn't count
 *  towards the leaderboard (cancelled, or never finished). */
export function eventFinishes(state: EventState): EventFinish[] | null {
  if (!state.eventFinished) return null;
  const playerMap = new Map(state.players.map((p) => [p.id, p]));

  if (state.mode === 'single' || state.mode === 'double') {
    let placings;
    let wins;
    if (state.mode === 'single') {
      if (!state.singleBracket) return null;
      placings = singleEliminationPlacings(state.singleBracket);
      wins = singleElimWins(state.singleBracket);
    } else {
      if (!state.doubleBracket) return null;
      placings = doubleEliminationPlacings(state.doubleBracket);
      wins = doubleElimWins(state.doubleBracket);
    }
    const finishes: EventFinish[] = [];
    for (const p of placings) {
      const player = playerMap.get(p.playerId);
      if (player === undefined) continue;
      finishes.push({
        player,
        place: p.place,
        wins: wins.get(p.playerId) ?? 0,
      });
    }
    return finishes;
  }

  const mode =
    state.mode === 'league'
      ? 'league'
      : swissStandingsMode(matchFormatOf(state));
  const standings = computeStandings(
    state.players,
    matchesThroughRound(state.matches, state.round),
    mode,
    state.standingsOrder ?? [],
  );
  const finishes: EventFinish[] = [];
  for (const row of standings) {
    const player = playerMap.get(row.id);
    if (player === undefined) continue;
    finishes.push({ player, place: row.rank, wins: row.wins });
  }
  return finishes;
}

/** Players are only names typed per event, so "Galih" and "galih " are the
 *  same person. Nothing smarter (nicknames, typos) for now. */
export function playerKey(name: string): string {
  return name.trim().toLowerCase();
}

export interface LeaderboardRow {
  key: string;
  /** The capitalization from their most recent event. */
  name: string;
  /** Deck from the most recent event they had one recorded in. */
  deckPokemon1?: string;
  deckPokemon2?: string;
  points: number;
  events: number;
  wins: number;
  gold: number;
  silver: number;
  bronze: number;
  /** Standard competition ranking: players level on every sort key share it. */
  rank: number;
}

/** A leaderboard season. Calendar quarters for now; change `seasonOf` to
 *  re-cut them (and the toggle follows). */
export interface Season {
  key: string;
  label: string;
}

const SEASON_LABELS = ['Jan–Mar', 'Apr–Jun', 'Jul–Sep', 'Oct–Dec'];

/** The season an event belongs to, read from its date in the viewer's own
 *  timezone (the same day the archive prints). Null for a bad timestamp. */
export function seasonOf(iso: string): Season | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const quarter = Math.floor(date.getMonth() / 3);
  return {
    key: `${year}-Q${quarter + 1}`,
    label: `${SEASON_LABELS[quarter]} ${year}`,
  };
}

/** Every season some finished event falls in, newest first. */
export function seasonsOf(events: ArchivedEventSummary[]): Season[] {
  const byKey = new Map<string, Season>();
  for (const ev of events) {
    if (!ev.state.eventFinished) continue;
    const season = seasonOf(ev.created_at);
    if (season !== null) byKey.set(season.key, season);
  }
  return [...byKey.values()].sort((a, b) => b.key.localeCompare(a.key));
}

/** Orders two rows best-first on everything that decides a place. */
function compareRows(a: LeaderboardRow, b: LeaderboardRow): number {
  return (
    b.points - a.points ||
    b.gold - a.gold ||
    b.silver - a.silver ||
    b.bronze - a.bronze ||
    b.wins - a.wins
  );
}

/**
 * Tally every finished event into one ranking. Pass `seasonKey` to count only
 * that season's events; omit it for all-time.
 */
export function buildLeaderboard(
  events: ArchivedEventSummary[],
  seasonKey?: string,
): LeaderboardRow[] {
  // Oldest first, so a later event's spelling and deck overwrite earlier ones.
  const ordered = [...events].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const rows = new Map<string, LeaderboardRow>();

  for (const ev of ordered) {
    if (seasonKey !== undefined && seasonOf(ev.created_at)?.key !== seasonKey) {
      continue;
    }
    const finishes = eventFinishes(ev.state);
    if (finishes === null) continue;

    // Two entries with the same name in one event would otherwise count the
    // event twice for one person; keep the better finish.
    const best = new Map<string, EventFinish>();
    for (const f of finishes) {
      const key = playerKey(f.player.name);
      if (key === '') continue;
      const seen = best.get(key);
      if (seen === undefined || isBetterFinish(f, seen)) best.set(key, f);
    }

    for (const [key, f] of best) {
      let row = rows.get(key);
      if (row === undefined) {
        row = {
          key,
          name: '',
          points: 0,
          events: 0,
          wins: 0,
          gold: 0,
          silver: 0,
          bronze: 0,
          rank: 0,
        };
        rows.set(key, row);
      }
      row.name = f.player.name.trim();
      if (f.player.deckPokemon1 || f.player.deckPokemon2) {
        row.deckPokemon1 = f.player.deckPokemon1;
        row.deckPokemon2 = f.player.deckPokemon2;
      }
      row.points += placementPoints(f.place, ev.state.players.length);
      row.events += 1;
      row.wins += f.wins;
      if (f.place === 1) row.gold += 1;
      if (f.place === 2) row.silver += 1;
      if (f.place === 3) row.bronze += 1;
    }
  }

  const sorted = [...rows.values()].sort(
    (a, b) => compareRows(a, b) || a.name.localeCompare(b.name),
  );
  sorted.forEach((row, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && compareRows(prev, row) === 0) {
      row.rank = prev.rank;
    } else {
      row.rank = i + 1;
    }
  });
  return sorted;
}

function isBetterFinish(a: EventFinish, b: EventFinish): boolean {
  if (a.place === null) return false;
  if (b.place === null) return true;
  return a.place < b.place;
}

/** The scoring table in words, for the note under the leaderboard. */
export function scoringSummary(): string {
  const s = LEADERBOARD_SCORING;
  const places = Object.entries(s.placePoints)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([place, pts]) => `${ordinal(Number(place))} = ${pts}`);
  return [
    ...places,
    `top ${s.topCutSize} = ${s.topCutPoints}`,
    `played = ${s.participationPoints}`,
  ].join(', ');
}
