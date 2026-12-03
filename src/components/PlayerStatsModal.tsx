import { useState, type ReactElement } from 'react';
import { MONTH_NAMES, ordinal } from '../lib/playerResult';
import type { LeaderboardRow } from '../lib/leaderboard';
import {
  deckName,
  formatMatchCount,
  formatRecord,
  formatWinLoss,
  formatWinRate,
  MIN_MATCHES_FOR_BEST,
} from '../lib/playerStats';
import type { DeckRecord, PlayerStats } from '../lib/playerStats';
import DeckSprites from './DeckSprites';
import Modal from './Modal';

interface PlayerStatsModalProps {
  onClose: () => void;
  row: LeaderboardRow;
  stats: PlayerStats;
  /** "All-time" or the season's name, shown above the player's name. */
  periodLabel: string;
}

/** Decks listed before "Show all"; a regular can have a dozen. */
const DECKS_SHOWN = 5;

/** DeckSprites reads a deck off a player; a deck carries the same two fields. */
function spritesOf(deck: DeckRecord) {
  return {
    id: deck.key,
    name: deckName(deck),
    deckPokemon1: deck.deckPokemon1,
    deckPokemon2: deck.deckPokemon2,
  };
}

function plural(n: number, word: string): string {
  if (n === 1) return `${n} ${word}`;
  return `${n} ${word}s`;
}

/** "Nov 2026", in the viewer's timezone like the rest of the dates. */
function monthOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${MONTH_NAMES[date.getMonth()].slice(0, 3)} ${date.getFullYear()}`;
}

/** "7 events · 66%" under a highlighted deck. */
function EventsAndRate({ deck }: { deck: DeckRecord }) {
  return (
    <span className="tk-pstats-meta">
      {plural(deck.events, 'event')} · {formatWinRate(deck)}
    </span>
  );
}

/** "12 Matches · 8W–4L"; the two halves wrap apart on a narrow card. */
function MatchesAndWinLoss({ deck }: { deck: DeckRecord }) {
  return (
    <span className="tk-pstats-meta tk-pstats-meta--wrap">
      <span>{formatMatchCount(deck)}</span> · <span>{formatWinLoss(deck)}</span>
    </span>
  );
}

function Highlight({
  label,
  deck,
  empty = '–',
  Meta = EventsAndRate,
}: {
  label: string;
  deck?: DeckRecord;
  /** Shown in place of a deck when there isn't one. */
  empty?: string;
  /** The line under the deck's name. */
  Meta?: (props: { deck: DeckRecord }) => ReactElement;
}) {
  return (
    <div className="tk-pstats-highlight">
      <span className="tk-perf-stat-label">{label}</span>
      {deck === undefined ? (
        <span className="tk-pstats-highlight-empty">{empty}</span>
      ) : (
        <>
          <DeckSprites player={spritesOf(deck)} size="xs" />
          <span className="tk-pstats-deckname">{deckName(deck)}</span>
          <Meta deck={deck} />
        </>
      )}
    </div>
  );
}

/** A leaderboard player's match record and the decks they've played. */
export default function PlayerStatsModal({
  onClose,
  row,
  stats,
  periodLabel,
}: PlayerStatsModalProps) {
  const [showAllDecks, setShowAllDecks] = useState(false);
  const skipped = stats.eventsWithoutDecks;
  const hasMoreDecks = stats.decks.length > DECKS_SHOWN;
  let shownDecks = stats.decks;
  if (hasMoreDecks && !showAllDecks) {
    shownDecks = stats.decks.slice(0, DECKS_SHOWN);
  }
  let toggleLabel = `Show all ${stats.decks.length} decks`;
  if (showAllDecks) toggleLabel = 'Show less';
  return (
    <Modal
      open
      onClose={onClose}
      className="tk-modal--perf"
      title={
        <span className="tk-perf-title">
          <DeckSprites player={{ id: row.key, ...row }} />
          <span className="tk-perf-title-text">
            <span className="tk-perf-title-event">{periodLabel}</span>
            <span className="tk-perf-title-main">{row.name}'s Stats</span>
            <span className="tk-perf-title-place">
              {ordinal(row.rank)} · {row.points} pts
            </span>
          </span>
        </span>
      }
    >
      <div className="tk-perf-stats">
        <div className="tk-perf-stat">
          <span className="tk-perf-stat-label">W–L</span>
          <span className="tk-perf-stat-value">
            {formatRecord(stats.overall)}
          </span>
        </div>
        <div className="tk-perf-stat">
          <span className="tk-perf-stat-label">Win rate</span>
          <span className="tk-perf-stat-value">
            {formatWinRate(stats.overall)}
          </span>
        </div>
        <div className="tk-perf-stat">
          <span className="tk-perf-stat-label">Events</span>
          <span className="tk-perf-stat-value">{stats.events}</span>
        </div>
      </div>

      <div className="tk-pstats-highlights">
        <Highlight
          label="Most played"
          deck={stats.mostPlayed}
          Meta={MatchesAndWinLoss}
        />
        <Highlight
          label="Most successful"
          deck={stats.mostSuccessful}
          empty="No winning deck yet"
        />
      </div>

      <h4 className="tk-perf-heading">Deck history</h4>
      {stats.decks.length === 0 ? (
        <div className="tk-perf-empty">No decks recorded yet.</div>
      ) : (
        <ul className="tk-pstats-decks">
          {shownDecks.map((deck) => (
            <li key={deck.key} className="tk-pstats-deck">
              <span className="tk-pstats-deck-sprites">
                <DeckSprites player={spritesOf(deck)} size="xs" />
              </span>
              <span className="tk-pstats-deck-who">
                <span className="tk-pstats-deckname">{deckName(deck)}</span>
                <span className="tk-pstats-meta">
                  {plural(deck.events, 'event')} · last{' '}
                  {monthOf(deck.lastPlayed)}
                </span>
              </span>
              <span className="tk-pstats-deck-record">
                <span className="tk-pstats-rate">{formatWinRate(deck)}</span>
                <span className="tk-pstats-wl tk-mono">
                  {formatRecord(deck)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {hasMoreDecks && (
        <button
          type="button"
          className="tk-btn ghost tk-pstats-toggle"
          onClick={() => setShowAllDecks(!showAllDecks)}
        >
          {toggleLabel}
        </button>
      )}

      <p className="tk-pstats-note">
        Win rate is wins out of all matches; a draw isn't a win and a double
        loss is a loss. Byes and drop forfeits don't count. Most successful is
        the best deck winning at least half its matches, preferring ones with{' '}
        {MIN_MATCHES_FOR_BEST}+ matches.
        {skipped > 0 &&
          ` Deck stats leave out ${plural(skipped, 'event')} where not every deck was entered.`}
      </p>
    </Modal>
  );
}
