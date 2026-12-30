import {
  computeStandings,
  doubleEliminationPlacings,
  matchesThroughRound,
  singleEliminationPlacings,
  swissStandingsMode,
} from '../engine/tournament';
import type { Player } from '../engine/tournament';
import {
  countsTowardLeaderboard,
  matchFormatOf,
  playerCounts,
} from './eventStore';
import { aliasMap, PLAYER_ALIASES } from './playerAliases';
import { MONTH_NAMES, ordinal } from './playerResult';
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

/** How many places the leaderboard lists. Players tied for the last place
 *  shown all make it, so the list can run a little longer than this. */
export const LEADERBOARD_SIZE = 20;

/** The rows that make the cut: everyone placed `size` or better. */
export function topRows(
  rows: LeaderboardRow[],
  size: number = LEADERBOARD_SIZE,
): LeaderboardRow[] {
  return rows.filter((row) => row.rank <= size);
}

/** One player's finish in one finished event. */
export interface EventFinish {
  player: Player;
  /** 1 for the winner. Null only if a bracket somehow never settled them. */
  place: number | null;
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

/** Where everyone finished in one event, or null when it doesn't count
 *  towards the leaderboard (cancelled, never finished, or left off it by the
 *  organizer). */
export function eventFinishes(state: EventState): EventFinish[] | null {
  if (!state.eventFinished) return null;
  if (!countsTowardLeaderboard(state)) return null;
  const playerMap = new Map(state.players.map((p) => [p.id, p]));

  if (state.mode === 'single' || state.mode === 'double') {
    let placings;
    if (state.mode === 'single') {
      if (!state.singleBracket) return null;
      placings = singleEliminationPlacings(state.singleBracket);
    } else {
      if (!state.doubleBracket) return null;
      placings = doubleEliminationPlacings(state.doubleBracket);
    }
    const finishes: EventFinish[] = [];
    for (const p of placings) {
      const player = playerMap.get(p.playerId);
      if (player === undefined) continue;
      finishes.push({ player, place: p.place });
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
    finishes.push({ player, place: row.rank });
  }
  return finishes;
}

const ALIASES = aliasMap(PLAYER_ALIASES);

/** Players are only names typed per event, so "Galih" and "galih " are the
 *  same person, and so is "Galih (Mikazel18)": anything in brackets is an
 *  in-game handle, as the online league entered them. Other spellings of one
 *  player are listed by hand in `PLAYER_ALIASES`. Matching on "contains"
 *  was ruled out: it would merge "Jo" into "Jojo" and "Joshua". */
export function playerKey(
  name: string,
  aliases: Map<string, string> = ALIASES,
): string {
  let key = name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  // A name that is nothing but a bracketed handle still needs a key.
  if (key === '') key = name.trim().toLowerCase();
  return aliases.get(key) ?? key;
}

/**
 * Sign-ups that share an email, by registration id: each admitted
 * registration with an email points at one id that every sign-up with that
 * email shares. It never holds the email itself (see
 * `listEmailIdentities` and `registration_identities()` in schema.sql), so
 * it is safe to hold on a public page.
 */
export type EmailIdentities = ReadonlyMap<string, string>;

const NO_IDENTITIES: EmailIdentities = new Map();

/** Leaderboard keys for email identities start with this, which keeps them
 *  apart from name keys. Names are typed per event, so a name can't be
 *  ruled out completely, but none will look like this followed by a uuid. */
const EMAIL_KEY_PREFIX = 'id:';

/**
 * Works out which leaderboard player each roster entry belongs to: by email
 * first, then by name (`playerKey`).
 *
 * - A player who signed up with an email is matched on that email, so two
 *   people with the same name stay apart, and one person who writes their
 *   name differently stays together.
 * - A player with no email (typed in by the organizer, signed up without
 *   one, or from before sign-ups existed) joins the email player who has
 *   played under the same name, when exactly one has. That keeps their
 *   older, name-only results with them.
 * - When two or more email players share that name, nobody can tell which
 *   of them it was, so the name-only results stay on a row of their own.
 *
 * Build it from every event, not one season's, so a player keeps the same
 * key whichever period is on screen.
 */
export function playerResolver(
  events: ArchivedEventSummary[],
  identities: EmailIdentities = NO_IDENTITIES,
): (player: Player) => string {
  const emailOf = (player: Player): string | undefined => {
    if (player.registrationId === undefined) return undefined;
    return identities.get(player.registrationId);
  };

  // Every email identity that has played under each name.
  const namedBy = new Map<string, Set<string>>();
  for (const ev of events) {
    for (const player of ev.state.players) {
      const email = emailOf(player);
      if (email === undefined) continue;
      const name = playerKey(player.name);
      const owners = namedBy.get(name) ?? new Set<string>();
      owners.add(email);
      namedBy.set(name, owners);
    }
  }

  return (player) => {
    const email = emailOf(player);
    if (email !== undefined) return EMAIL_KEY_PREFIX + email;
    const name = playerKey(player.name);
    const owners = namedBy.get(name);
    if (owners !== undefined && owners.size === 1) {
      const [only] = owners;
      return EMAIL_KEY_PREFIX + only;
    }
    return name;
  };
}

export interface LeaderboardRow {
  key: string;
  /** The capitalization from their most recent event. */
  name: string;
  /** Their most-played deck (see `favoriteDeck`). */
  deckPokemon1?: string;
  deckPokemon2?: string;
  points: number;
  events: number;
  gold: number;
  silver: number;
  bronze: number;
  /** Standard competition ranking: players level on every sort key share it. */
  rank: number;
}

/** A leaderboard season: one calendar month. Change `seasonOf` to re-cut
 *  them (and the toggle follows). */
export interface Season {
  key: string;
  label: string;
}

/** The season an event belongs to, read from its date in the viewer's own
 *  timezone (the same day the archive prints). Null for a bad timestamp. */
export function seasonOf(iso: string): Season | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = date.getMonth();
  return {
    // Zero-padded so keys sort by date as plain strings.
    key: `${year}-${String(month + 1).padStart(2, '0')}`,
    label: `${MONTH_NAMES[month]} ${year}`,
  };
}

/** Every season some counted, finished event falls in, newest first. */
export function seasonsOf(events: ArchivedEventSummary[]): Season[] {
  const byKey = new Map<string, Season>();
  for (const ev of events) {
    if (!ev.state.eventFinished) continue;
    if (!countsTowardLeaderboard(ev.state)) continue;
    const season = seasonOf(ev.created_at);
    if (season !== null) byKey.set(season.key, season);
  }
  return [...byKey.values()].sort((a, b) => b.key.localeCompare(a.key));
}

/** Orders two rows best-first on everything that decides a place: points,
 *  then the best finishes. Match wins don't count, only where people placed. */
function compareRows(a: LeaderboardRow, b: LeaderboardRow): number {
  return (
    b.points - a.points ||
    b.gold - a.gold ||
    b.silver - a.silver ||
    b.bronze - a.bronze
  );
}

/**
 * Tally every finished event into one ranking. Pass `seasonKey` to count only
 * that season's events; omit it for all-time. `identities` matches players
 * by email first (see `playerResolver`); without it, by name only.
 */
export function buildLeaderboard(
  events: ArchivedEventSummary[],
  seasonKey?: string,
  identities: EmailIdentities = NO_IDENTITIES,
): LeaderboardRow[] {
  const resolve = playerResolver(events, identities);
  // Oldest first, so a later event's spelling overwrites earlier ones and the
  // last deck recorded in `decks` is the most recent.
  const ordered = [...events].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const rows = new Map<string, LeaderboardRow>();
  const decks = new Map<string, DeckUse[]>();

  for (const ev of ordered) {
    if (seasonKey !== undefined && seasonOf(ev.created_at)?.key !== seasonKey) {
      continue;
    }
    const finishes = eventFinishes(ev.state);
    if (finishes === null) continue;

    // Two entries for the same person in one event would otherwise count the
    // event twice for them; keep the better finish.
    const best = new Map<string, EventFinish>();
    for (const f of finishes) {
      // Opted out for this event: no points, no event, no deck. Nobody
      // moves up into their place; the others finished where they finished.
      if (!playerCounts(f.player)) continue;
      const key = resolve(f.player);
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
          gold: 0,
          silver: 0,
          bronze: 0,
          rank: 0,
        };
        rows.set(key, row);
      }
      row.name = f.player.name.trim();
      if (f.player.deckPokemon1 || f.player.deckPokemon2) {
        const uses = decks.get(key) ?? [];
        uses.push({
          deckPokemon1: f.player.deckPokemon1,
          deckPokemon2: f.player.deckPokemon2,
        });
        decks.set(key, uses);
      }
      row.points += placementPoints(f.place, ev.state.players.length);
      row.events += 1;
      if (f.place === 1) row.gold += 1;
      if (f.place === 2) row.silver += 1;
      if (f.place === 3) row.bronze += 1;
    }
  }

  for (const [key, row] of rows) {
    const deck = favoriteDeck(decks.get(key) ?? []);
    row.deckPokemon1 = deck?.deckPokemon1;
    row.deckPokemon2 = deck?.deckPokemon2;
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

interface DeckUse {
  deckPokemon1?: string;
  deckPokemon2?: string;
}

/** The same two Pokémon are one deck whichever slot each was entered in. */
export function deckKey(deck: DeckUse): string {
  return [deck.deckPokemon1 ?? '', deck.deckPokemon2 ?? ''].sort().join('+');
}

/**
 * The deck a player brought most often, from their decks oldest first. A tie
 * goes to the one they played most recently, and that latest entry also
 * decides which Pokémon shows first.
 */
export function favoriteDeck(uses: DeckUse[]): DeckUse | undefined {
  const tally = new Map<string, { count: number; last: number }>();
  uses.forEach((deck, i) => {
    const key = deckKey(deck);
    const count = (tally.get(key)?.count ?? 0) + 1;
    tally.set(key, { count, last: i });
  });
  let best: { count: number; last: number } | undefined;
  for (const entry of tally.values()) {
    if (
      best === undefined ||
      entry.count > best.count ||
      (entry.count === best.count && entry.last > best.last)
    ) {
      best = entry;
    }
  }
  if (best === undefined) return undefined;
  return uses[best.last];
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
