import { matchesThroughRound } from '../engine/tournament';
import type { Player } from '../engine/tournament';
import { countsTowardLeaderboard, playerCounts } from './eventStore';
import type { ArchivedEventSummary, EventState } from './eventStore';
import { getPokemon } from './pokemon';
import { deckKey, playerResolver, seasonOf } from './leaderboard';
import type { EmailIdentities } from './leaderboard';

/** Wins, losses and draws, from one player's (or one deck's) side. */
export interface MatchRecord {
  wins: number;
  losses: number;
  draws: number;
}

/** One deck a player brought, and how it did. */
export interface DeckRecord extends MatchRecord {
  key: string;
  /** In the order of the most recent entry. */
  deckPokemon1?: string;
  deckPokemon2?: string;
  /** Events it was played in. */
  events: number;
  /** `created_at` of the latest of them. */
  lastPlayed: string;
}

export interface PlayerStats {
  key: string;
  /** Every finished event, whether or not decks were entered in it. */
  overall: MatchRecord;
  events: number;
  /** Only events where every player has a deck entered, best win rate first
   *  (see `byWinRate`). */
  decks: DeckRecord[];
  /** Events in `overall` that `decks` leaves out. */
  eventsWithoutDecks: number;
  mostPlayed?: DeckRecord;
  mostSuccessful?: DeckRecord;
}

/** "Most successful" prefers decks with at least this many matches, so one
 *  good night (a single 3–0) doesn't beat a deck that went 7–4. Matches, not
 *  events: one league night is 15 rounds, one casual is 3. */
export const MIN_MATCHES_FOR_BEST = 5;

/** …and only a deck that wins at least this share of its matches counts as
 *  successful at all, so a 0–5 deck never shows up just for being the only
 *  one played often enough. */
export const MIN_RATE_FOR_BEST = 0.5;

/** Wins over every match played, draws counting as not-a-win. Null with no
 *  matches, where there's no rate to show. */
export function winRate(record: MatchRecord): number | null {
  const played = record.wins + record.losses + record.draws;
  if (played === 0) return null;
  return record.wins / played;
}

/** "56%", or "–" when nothing has been played. */
export function formatWinRate(record: MatchRecord): string {
  const rate = winRate(record);
  if (rate === null) return '–';
  return `${Math.round(rate * 100)}%`;
}

/** "6–5", or wins–draws–losses ("6–1–5") when there are draws, like the
 *  event standings. Double losses are already in `losses`. */
export function formatRecord(record: MatchRecord): string {
  if (record.draws > 0) {
    return `${record.wins}–${record.draws}–${record.losses}`;
  }
  return `${record.wins}–${record.losses}`;
}

/** "12 Matches", "1 Match". */
export function formatMatchCount(record: MatchRecord): string {
  const count = matchCount(record);
  if (count === 1) return '1 Match';
  return `${count} Matches`;
}

/** "Alakazam / Dusknoir". */
export function deckName(deck: {
  deckPokemon1?: string;
  deckPokemon2?: string;
}): string {
  const names: string[] = [];
  for (const id of [deck.deckPokemon1, deck.deckPokemon2]) {
    const entry = getPokemon(id);
    if (entry !== undefined) names.push(entry.name);
  }
  return names.join(' / ');
}

function hasDeck(player: Player): boolean {
  return Boolean(player.deckPokemon1) || Boolean(player.deckPokemon2);
}

/** Deck stats only use events where every player's deck was entered (at least
 *  one Pokémon each), so a deck's record never mixes in unknown opponents. */
export function everyDeckEntered(state: EventState): boolean {
  return state.players.length > 0 && state.players.every(hasDeck);
}

interface Decided {
  p1Id: string;
  p2Id: string;
  /** Null when neither player won: a draw or a double loss. */
  winnerId: string | null;
  doubleLoss: boolean;
}

/**
 * Every match in an event that was actually played to a result. Byes, unplayed
 * matches and matches decided by a drop are left out: none of them says
 * anything about how a deck plays.
 */
export function decidedMatches(state: EventState): Decided[] {
  const out: Decided[] = [];

  for (const m of matchesThroughRound(state.matches ?? [], state.round)) {
    if (m.isBye || m.p2Id === undefined || m.forfeited) continue;
    if (m.result === undefined || m.result === null) continue;
    let winnerId: string | null = null;
    if (m.result === 'p1') winnerId = m.p1Id;
    if (m.result === 'p2') winnerId = m.p2Id;
    out.push({
      p1Id: m.p1Id,
      p2Id: m.p2Id,
      winnerId,
      doubleLoss: m.result === 'double_loss',
    });
  }

  const bracketMatches: {
    p1Id: string | null;
    p2Id: string | null;
    winnerId: string | null;
  }[] = [];
  if (state.singleBracket) {
    bracketMatches.push(...state.singleBracket.rounds.flat());
  }
  if (state.doubleBracket) {
    const b = state.doubleBracket;
    bracketMatches.push(...b.wbRounds.flat());
    for (const round of b.lbRounds) bracketMatches.push(...round.matches);
    bracketMatches.push(b.grandFinal);
    if (b.grandFinalReset.active) bracketMatches.push(b.grandFinalReset);
  }
  // A bracket slot with only one player is a bye that advanced them.
  for (const m of bracketMatches) {
    if (m.p1Id === null || m.p2Id === null || m.winnerId === null) continue;
    out.push({
      p1Id: m.p1Id,
      p2Id: m.p2Id,
      winnerId: m.winnerId,
      doubleLoss: false,
    });
  }
  return out;
}

/** One player's record in one event. A double loss is a loss. */
export function recordIn(state: EventState, playerIds: Set<string>) {
  const record: MatchRecord = { wins: 0, losses: 0, draws: 0 };
  for (const m of decidedMatches(state)) {
    const mine = playerIds.has(m.p1Id) || playerIds.has(m.p2Id);
    if (!mine) continue;
    if (m.doubleLoss) {
      record.losses += 1;
    } else if (m.winnerId === null) {
      record.draws += 1;
    } else if (playerIds.has(m.winnerId)) {
      record.wins += 1;
    } else {
      record.losses += 1;
    }
  }
  return record;
}

function add(into: MatchRecord, from: MatchRecord) {
  into.wins += from.wins;
  into.losses += from.losses;
  into.draws += from.draws;
}

function matchCount(record: MatchRecord): number {
  return record.wins + record.losses + record.draws;
}

/** Best win rate first. Level decks go by more matches played, then the one
 *  played most recently. */
export function byWinRate(a: DeckRecord, b: DeckRecord): number {
  const rateA = winRate(a) ?? -1;
  const rateB = winRate(b) ?? -1;
  return (
    rateB - rateA ||
    matchCount(b) - matchCount(a) ||
    b.lastPlayed.localeCompare(a.lastPlayed)
  );
}

/** More events first; a tie goes to the deck played most recently. */
function pickMostPlayed(decks: DeckRecord[]): DeckRecord | undefined {
  let best: DeckRecord | undefined;
  for (const deck of decks) {
    if (
      best === undefined ||
      deck.events > best.events ||
      (deck.events === best.events && deck.lastPlayed > best.lastPlayed)
    ) {
      best = deck;
    }
  }
  return best;
}

/** The best winning deck (50%+): among those with enough matches if any,
 *  otherwise among all of them. Undefined when no deck wins half its
 *  matches. */
function pickMostSuccessful(decks: DeckRecord[]): DeckRecord | undefined {
  const winning = decks.filter((d) => (winRate(d) ?? 0) >= MIN_RATE_FOR_BEST);
  const seasoned = winning.filter((d) => matchCount(d) >= MIN_MATCHES_FOR_BEST);
  return bestByWinRate(seasoned) ?? bestByWinRate(winning);
}

/** Best win rate, then more wins, then the most recent. */
function bestByWinRate(decks: DeckRecord[]): DeckRecord | undefined {
  let best: DeckRecord | undefined;
  let bestRate = -1;
  for (const deck of decks) {
    const rate = winRate(deck);
    if (rate === null) continue;
    const better =
      best === undefined ||
      rate > bestRate ||
      (rate === bestRate && deck.wins > best.wins) ||
      (rate === bestRate &&
        deck.wins === best.wins &&
        deck.lastPlayed > best.lastPlayed);
    if (better) {
      best = deck;
      bestRate = rate;
    }
  }
  return best;
}

/**
 * One player's match record and deck history across finished events, matched
 * like the leaderboard: by email first, then by name. Pass `seasonKey` for one
 * season only, and the same `identities` the leaderboard was built with.
 */
export function buildPlayerStats(
  events: ArchivedEventSummary[],
  key: string,
  seasonKey?: string,
  identities?: EmailIdentities,
): PlayerStats {
  const resolve = playerResolver(events, identities);
  const ordered = [...events].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const stats: PlayerStats = {
    key,
    overall: { wins: 0, losses: 0, draws: 0 },
    events: 0,
    decks: [],
    eventsWithoutDecks: 0,
  };
  const decks = new Map<string, DeckRecord>();

  for (const ev of ordered) {
    if (!ev.state.eventFinished) continue;
    // Same events as the leaderboard the popup opens from.
    if (!countsTowardLeaderboard(ev.state)) continue;
    if (seasonKey !== undefined && seasonOf(ev.created_at)?.key !== seasonKey) {
      continue;
    }
    const mine = ev.state.players.filter(
      (p) => resolve(p) === key && playerCounts(p),
    );
    if (mine.length === 0) continue;

    const record = recordIn(ev.state, new Set(mine.map((p) => p.id)));
    add(stats.overall, record);
    stats.events += 1;

    const withDeck = mine.find(hasDeck);
    if (withDeck === undefined || !everyDeckEntered(ev.state)) {
      stats.eventsWithoutDecks += 1;
      continue;
    }
    const dk = deckKey(withDeck);
    let deck = decks.get(dk);
    if (deck === undefined) {
      deck = {
        key: dk,
        wins: 0,
        losses: 0,
        draws: 0,
        events: 0,
        lastPlayed: ev.created_at,
      };
      decks.set(dk, deck);
    }
    deck.deckPokemon1 = withDeck.deckPokemon1;
    deck.deckPokemon2 = withDeck.deckPokemon2;
    deck.events += 1;
    deck.lastPlayed = ev.created_at;
    add(deck, record);
  }

  stats.decks = [...decks.values()].sort(byWinRate);
  stats.mostPlayed = pickMostPlayed(stats.decks);
  stats.mostSuccessful = pickMostSuccessful(stats.decks);
  return stats;
}
