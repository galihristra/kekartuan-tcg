import { useEffect, useMemo, useState } from 'react';
import { listArchivedEvents, listEmailIdentities } from '../lib/eventStore';
import type { ArchivedEventSummary } from '../lib/eventStore';
import {
  LEADERBOARD_SCORING,
  LEADERBOARD_SIZE,
  topRows,
  buildLeaderboard,
  scoringSummary,
  seasonsOf,
} from '../lib/leaderboard';
import type { EmailIdentities, LeaderboardRow } from '../lib/leaderboard';
import DeckSprites from '../components/DeckSprites';
import PlayerStatsModal from '../components/PlayerStatsModal';
import { buildPlayerStats } from '../lib/playerStats';

const ALL_TIME = 'all';

/** DeckSprites reads a deck off a player; a row carries the same two fields. */
function deckOf(row: LeaderboardRow) {
  return {
    id: row.key,
    name: row.name,
    deckPokemon1: row.deckPokemon1,
    deckPokemon2: row.deckPokemon2,
  };
}

function plural(n: number, word: string): string {
  if (n === 1) return `${n} ${word}`;
  return `${n} ${word}s`;
}

/** 🥇2 🥈1 — only the medals a player actually has. */
function Medals({ row }: { row: LeaderboardRow }) {
  const medals: [string, number, string][] = [
    ['🥇', row.gold, '1st place'],
    ['🥈', row.silver, '2nd place'],
    ['🥉', row.bronze, '3rd place'],
  ];
  const earned = medals.filter(([, count]) => count > 0);
  if (earned.length === 0) return null;
  return (
    <span className="tk-lb-medals">
      {earned.map(([icon, count, label]) => (
        <span
          key={label}
          className="tk-lb-medal"
          title={`${plural(count, 'time')} ${label}`}
        >
          {icon}
          {count}
        </span>
      ))}
    </span>
  );
}

const PODIUM_STEPS = [
  { index: 1, tier: 'silver' },
  { index: 0, tier: 'gold' },
  { index: 2, tier: 'bronze' },
] as const;

/** The top three, 2nd–1st–3rd, on blocks of falling height. */
function Podium({
  rows,
  onSelect,
}: {
  rows: LeaderboardRow[];
  onSelect: (row: LeaderboardRow) => void;
}) {
  return (
    <div className="tk-podium">
      {PODIUM_STEPS.map(({ index, tier }) => {
        const row = rows[index];
        if (row === undefined) {
          return <div key={tier} className="tk-podium-col" />;
        }
        return (
          <div key={tier} className={`tk-podium-col tk-podium-col--${tier}`}>
            <button
              type="button"
              className="tk-podium-player"
              onClick={() => onSelect(row)}
            >
              <span className="tk-podium-deck">
                <DeckSprites player={deckOf(row)} />
              </span>
              <span className="tk-podium-name">{row.name}</span>
              <span className="tk-podium-points tk-mono">{row.points} pts</span>
            </button>
            <div className="tk-podium-block">
              <span className="tk-podium-rank">{row.rank}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LeaderboardList({
  rows,
  onSelect,
}: {
  rows: LeaderboardRow[];
  onSelect: (row: LeaderboardRow) => void;
}) {
  return (
    <ol className="tk-lb-list">
      {rows.map((row, i) => {
        // Shared ranks print once, like the event standings do.
        const showsRank = i === 0 || rows[i - 1].rank !== row.rank;
        return (
          <li key={row.key}>
            <button
              type="button"
              className="tk-lb-row"
              onClick={() => onSelect(row)}
            >
              <span className="tk-lb-rank tk-mono">
                {showsRank ? row.rank : ''}
              </span>
              <span className="tk-lb-deck">
                <DeckSprites player={deckOf(row)} size="xs" />
              </span>
              <span className="tk-lb-who">
                <span className="tk-lb-name">{row.name}</span>
                <span className="tk-lb-meta">
                  {plural(row.events, 'event')}
                  <Medals row={row} />
                </span>
              </span>
              <span className="tk-lb-points">
                <span className="tk-mono">{row.points}</span>
                <small>pts</small>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Everyone who has played a finished event, ranked by placement points. */
export default function LeaderboardPage() {
  const [events, setEvents] = useState<ArchivedEventSummary[] | null>(null);
  const [identities, setIdentities] = useState<EmailIdentities>(new Map());
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState(ALL_TIME);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  useEffect(() => {
    // Loaded together so the rows don't reshuffle once the emails arrive.
    // listEmailIdentities never rejects; without it, players match by name.
    Promise.all([listArchivedEvents(), listEmailIdentities()])
      .then(([evs, ids]) => {
        setIdentities(ids);
        setEvents(evs);
      })
      .catch((e) => {
        console.error('Failed to list events', e);
        setFailed(true);
      });
  }, []);

  const seasons = useMemo(() => seasonsOf(events ?? []), [events]);
  const rows = useMemo(() => {
    const seasonKey = period === ALL_TIME ? undefined : period;
    return buildLeaderboard(events ?? [], seasonKey, identities);
  }, [events, period, identities]);
  // Kept as a key and looked up in the current rows, so the popup's rank and
  // points always match the period on screen.
  const selected = rows.find((row) => row.key === selectedKey);
  const stats = useMemo(() => {
    if (selectedKey === null) return null;
    const seasonKey = period === ALL_TIME ? undefined : period;
    return buildPlayerStats(events ?? [], selectedKey, seasonKey, identities);
  }, [events, period, selectedKey, identities]);
  const selectRow = (row: LeaderboardRow) => setSelectedKey(row.key);
  const periodLabel =
    seasons.find((s) => s.key === period)?.label ?? 'All-time';

  let body;
  if (failed) {
    body = (
      <div className="tk-empty tk-empty--spaced">
        Couldn't load the leaderboard. Check your connection and refresh.
      </div>
    );
  } else if (events === null) {
    body = <div className="tk-empty tk-empty--spaced">Loading…</div>;
  } else if (rows.length === 0) {
    body = (
      <div className="tk-empty tk-empty--spaced">
        No finished events yet. Results show up here once an event is finished.
      </div>
    );
  } else {
    const shown = topRows(rows);
    body = (
      <>
        <Podium rows={rows} onSelect={selectRow} />
        <p className="tk-lb-hint">Tap a player to see their stats.</p>
        <LeaderboardList rows={shown} onSelect={selectRow} />
        {shown.length < rows.length && (
          <p className="tk-lb-more">
            Showing the top {LEADERBOARD_SIZE} of {rows.length} players.
          </p>
        )}
      </>
    );
  }

  return (
    <div className="tk-panel tk-lb">
      <div className="tk-roundbar">
        <div className="tk-roundlabel">Leaderboard</div>
        {/* A native select: a month per option keeps growing, and a phone
            opens its own picker for it. */}
        <span className="tk-lb-period">
          <select
            aria-label="Period"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value={ALL_TIME}>All-time</option>
            {seasons.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </span>
      </div>
      {body}
      <p className="tk-lb-scoring">
        Points per event: {scoringSummary()}.{' '}
        {LEADERBOARD_SCORING.topCutNeedsBiggerField &&
          `Top ${LEADERBOARD_SCORING.topCutSize} counts in events of more than ${LEADERBOARD_SCORING.topCutSize} players. `}
        Players are matched by the email they signed up with, or else by name,
        ignoring capitals.
      </p>
      {selected !== undefined && stats !== null && (
        <PlayerStatsModal
          row={selected}
          stats={stats}
          periodLabel={periodLabel}
          onClose={() => setSelectedKey(null)}
        />
      )}
    </div>
  );
}
