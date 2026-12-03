import { useEffect, useMemo, useState } from 'react';
import type { Player } from '../engine/tournament';
import { EVENT_DESCRIPTION_MAX_LENGTH, playerCounts } from '../lib/eventStore';
import type { MatchFormat, Mode, Registration } from '../lib/eventStore';
import { getPokemon, pokemonSpriteUrl } from '../lib/pokemon';
import EventLocation from './EventLocation';
import EventSlug from './EventSlug';
import FormatBadge, { MATCH_FORMAT_LABELS, MODE_LABELS } from './FormatBadge';
import { LeaderboardToggle, NotRankedBadge } from './LeaderboardSetting';
import PendingRegistrations from './PendingRegistrations';
import { useDecksHidden } from '../lib/deckVisibility';

const SELECTABLE_MODES: Mode[] = ['swiss', 'league'];

interface EventSidebarProps {
  isAdmin: boolean;
  eventId: string;
  eventSlug: string;
  onSlugChange: (slug: string) => Promise<string>;
  registrationOpen: boolean;
  onAdmitRegistrations: (regs: Registration[]) => Promise<void>;
  eventName: string;
  onEventNameChange: (name: string) => void;
  eventLocation: string;
  onEventLocationChange: (location: string) => void;
  eventDescription: string;
  onEventDescriptionChange: (description: string) => void;
  saveLabel: string;
  players: Player[];
  onRenamePlayer: (id: string, name: string) => void;
  onRemovePlayer: (id: string) => void;
  onDropPlayer: (id: string) => void;
  onAddPlayer: (name: string) => void;
  onEditDeck: (id: string) => void;
  eventActive: boolean;
  rosterLocked: boolean;
  /** Players added now join the running Swiss event from its next round. */
  lateEntryOpen: boolean;
  canAddPlayers: boolean;
  removablePlayerIds: Set<string>;
  mode: Mode;
  modeLocked: boolean;
  onModeChange: (mode: Mode) => void;
  matchFormat: MatchFormat;
  matchFormatLocked: boolean;
  onMatchFormatChange: (format: MatchFormat) => void;
  inLeaderboard: boolean;
  onInLeaderboardChange: (inLeaderboard: boolean) => void;
  roundsInput: string;
  onRoundsInputChange: (value: string) => void;
  roundsValid: boolean;
  minRounds: number;
  recommendedRounds: number;
  round: number;
  eventFinished: boolean;
  isEmpty: boolean;
  onCancelEventClick: () => void;
  onDeleteEventClick: () => void;
}

export default function EventSidebar({
  isAdmin,
  eventId,
  eventSlug,
  onSlugChange,
  registrationOpen,
  onAdmitRegistrations,
  eventName,
  onEventNameChange,
  eventLocation,
  onEventLocationChange,
  eventDescription,
  onEventDescriptionChange,
  saveLabel,
  players,
  onRenamePlayer,
  onRemovePlayer,
  onDropPlayer,
  onAddPlayer,
  onEditDeck,
  eventActive,
  rosterLocked,
  lateEntryOpen,
  canAddPlayers,
  removablePlayerIds,
  mode,
  modeLocked,
  onModeChange,
  matchFormat,
  matchFormatLocked,
  onMatchFormatChange,
  inLeaderboard,
  onInLeaderboardChange,
  roundsInput,
  onRoundsInputChange,
  roundsValid,
  minRounds,
  recommendedRounds,
  round,
  eventFinished,
  isEmpty,
  onCancelEventClick,
  onDeleteEventClick,
}: EventSidebarProps) {
  const [newName, setNewName] = useState('');
  // Roster collapses (mobile only, via CSS) once the event is active so live
  // pairings/standings lead. Auto-collapse the moment the event starts running.
  const [rosterOpen, setRosterOpen] = useState(!eventActive);
  useEffect(() => {
    if (eventActive) setRosterOpen(false);
  }, [eventActive]);

  const handleAdd = () => {
    if (!newName.trim()) return;
    onAddPlayer(newName);
    setNewName('');
  };

  // Once the event runs, the suggestion no longer applies, but the organizer
  // can still raise the count for players who joined late.
  let roundsHint = '';
  if (!roundsValid) roundsHint = `min ${minRounds} rounds`;
  else if (round === 0) roundsHint = `suggested ${recommendedRounds}`;
  else if (isAdmin) roundsHint = 'can still add rounds';

  // Decks stay with the organizers until the event is finished; say so on
  // both sides, so a player doesn't think theirs went missing and an organizer
  // knows the decks they see aren't public yet.
  const hideDecks = useDecksHidden();
  let deckNote = '';
  if (players.length > 0 && !eventFinished) {
    if (hideDecks) deckNote = 'Decks are revealed when the event finishes.';
    else if (isAdmin)
      deckNote = 'Only organizers see decks until the event finishes.';
  }

  const admittedIds = useMemo(
    () =>
      new Set(
        players
          .map((p) => p.registrationId)
          .filter((id): id is string => id != null),
      ),
    [players],
  );

  return (
    <div className={`tk-panel ${!rosterOpen ? 'is-collapsed' : ''}`}>
      {isAdmin ? (
        <input
          className="tk-eventname"
          value={eventName}
          placeholder="Event name"
          onChange={(e) => onEventNameChange(e.target.value)}
        />
      ) : (
        // A disabled input clips a long name with no way to focus or scroll
        // it, so non-admins get the name as selectable text instead.
        eventName && <div className="tk-eventname-readonly">{eventName}</div>
      )}
      {/* Shown to everyone, and to the organizer even while the pickers below
          are still open: participants should see what they signed up for, and
          the organizer should see a wrong pick before round 1 locks it. */}
      <div className="tk-format-badge-row">
        <FormatBadge mode={mode} matchFormat={matchFormat} />
        {!inLeaderboard && <NotRankedBadge />}
      </div>
      {/* The link the organizer hands out — theirs to manage, so admin-only.
          Everyone else already has it in the address bar. */}
      {isAdmin && (
        <EventSlug
          slug={eventSlug}
          onSave={onSlugChange}
          registrationOpen={registrationOpen}
        />
      )}
      {isAdmin && !modeLocked && (
        <div className="tk-rounds-setting">
          <label htmlFor="tk-event-format">Format</label>
          <select
            id="tk-event-format"
            value={mode}
            onChange={(e) => onModeChange(e.target.value as Mode)}
          >
            {SELECTABLE_MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_LABELS[m]}
              </option>
            ))}
          </select>
          <span className="tk-hint">locks once players are added</span>
        </div>
      )}
      {/* League is always Best of 3, so only Swiss asks. */}
      {mode === 'swiss' && isAdmin && !matchFormatLocked && (
        <div className="tk-rounds-setting">
          <label htmlFor="tk-match-format">Match</label>
          <select
            id="tk-match-format"
            value={matchFormat}
            onChange={(e) => onMatchFormatChange(e.target.value as MatchFormat)}
          >
            {(['bo1', 'bo3'] as MatchFormat[]).map((f) => (
              <option key={f} value={f}>
                {MATCH_FORMAT_LABELS[f]}
              </option>
            ))}
          </select>
          <span className="tk-hint">locks when round 1 starts</span>
        </div>
      )}
      {/* Never locks: a casual night can be taken off the leaderboard (or put
          back) after the fact. */}
      {isAdmin && (
        <LeaderboardToggle
          checked={inLeaderboard}
          onChange={onInLeaderboardChange}
        />
      )}
      {/* Above the description: it's the one detail people act on. */}
      <EventLocation
        isAdmin={isAdmin}
        value={eventLocation}
        onChange={onEventLocationChange}
      />
      {isAdmin ? (
        <div className="tk-eventdescription-wrap">
          <textarea
            className="tk-eventdescription"
            value={eventDescription}
            placeholder="Event details — start time, prizes, rules… (optional)"
            maxLength={EVENT_DESCRIPTION_MAX_LENGTH}
            rows={3}
            onChange={(e) => onEventDescriptionChange(e.target.value)}
          />
          <div className="tk-eventdescription-count tk-hint">
            {eventDescription.length}/{EVENT_DESCRIPTION_MAX_LENGTH}
          </div>
        </div>
      ) : (
        // Plain text for everyone else — a disabled textarea would make them
        // drag the resize handle to read a description longer than 3 rows.
        eventDescription && (
          <div className="tk-eventdescription-wrap">
            <p className="tk-eventdescription-readonly">{eventDescription}</p>
          </div>
        )
      )}
      {/* Only admins can edit, so only admins have a save to report on. */}
      {isAdmin && <div className="tk-savestatus tk-hint">{saveLabel}</div>}
      {isAdmin && registrationOpen && (
        <PendingRegistrations
          eventId={eventId}
          onAdmit={onAdmitRegistrations}
          admittedIds={admittedIds}
        />
      )}
      <button
        type="button"
        className="tk-roster-toggle"
        aria-expanded={rosterOpen}
        onClick={() => setRosterOpen((o) => !o)}
      >
        <h3>Participants · {players.length}</h3>
        <svg
          className={`tk-roster-caret ${rosterOpen ? 'is-open' : ''}`}
          width="18"
          height="18"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path
            d="M4 6l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div className="tk-roster-list">
        {deckNote && <p className="tk-hint tk-roster-note">{deckNote}</p>}
        {players.map((p, i) => {
          const deck1 = hideDecks ? undefined : getPokemon(p.deckPokemon1);
          const deck2 = hideDecks ? undefined : getPokemon(p.deckPokemon2);
          return (
            <div className="tk-roster-row" key={p.id}>
              <span className="tk-seed">{i + 1}</span>
              {deck1 && (
                <img
                  className="tk-deck-sprite-mini"
                  src={pokemonSpriteUrl(deck1)}
                  alt={deck1.name}
                  loading="lazy"
                />
              )}
              {deck2 && (
                <img
                  className="tk-deck-sprite-mini"
                  src={pokemonSpriteUrl(deck2)}
                  alt={deck2.name}
                  loading="lazy"
                />
              )}
              {/* Long names ellipsize in the narrow sidebar, so keep the full
                  one reachable on hover. */}
              <input
                value={p.name}
                title={p.name}
                disabled={!isAdmin}
                onChange={(e) => onRenamePlayer(p.id, e.target.value)}
              />
              {p.dropped && <span className="tk-hint">(dropped)</span>}
              {p.joinedRound !== undefined && !p.dropped && (
                <span
                  className="tk-hint tk-late-tag"
                  title={`Joined late: starts in round ${p.joinedRound}`}
                >
                  joined R{p.joinedRound}
                </span>
              )}
              {!playerCounts(p) && (
                <span
                  className="tk-hint tk-late-tag"
                  title="Playing for fun: this result won't count toward the leaderboard."
                >
                  unranked
                </span>
              )}
              {isAdmin && (
                <button
                  className="tk-btn ghost tk-btn--sm"
                  onClick={() => onEditDeck(p.id)}
                >
                  Deck
                </button>
              )}
              {isAdmin && removablePlayerIds.has(p.id) && (
                <button className="tk-x" onClick={() => onRemovePlayer(p.id)}>
                  ×
                </button>
              )}
              {/* A bracket has no next round to leave out of: someone who
                  leaves an elimination event loses their match instead. */}
              {isAdmin &&
                rosterLocked &&
                mode !== 'single' &&
                mode !== 'double' &&
                !removablePlayerIds.has(p.id) &&
                !p.dropped &&
                !eventFinished && (
                  <button
                    className="tk-btn ghost tk-btn--sm"
                    onClick={() => onDropPlayer(p.id)}
                  >
                    Drop
                  </button>
                )}
            </div>
          );
        })}
        {isAdmin && (
          <div className="tk-add">
            <input
              placeholder={lateEntryOpen ? 'Add late player…' : 'Add player…'}
              value={newName}
              disabled={!canAddPlayers}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            />
            <button
              className="tk-btn"
              disabled={!canAddPlayers}
              onClick={handleAdd}
            >
              Add
            </button>
          </div>
        )}
        {isAdmin && lateEntryOpen && (
          <p className="tk-suggest">
            Late players join from round {round + 1}. Each round they missed
            counts as a loss.
          </p>
        )}
        {isAdmin && rosterLocked && !lateEntryOpen && !eventFinished && (
          <p className="tk-suggest">
            Roster is locked while the event is running.
          </p>
        )}
        {!isAdmin && (
          <p className="tk-suggest">
            View-only — sign in as organizer to manage the participants.
          </p>
        )}
        {mode === 'swiss' && (
          <div className="tk-rounds-setting">
            <label htmlFor="tk-round-count">Rounds</label>
            <input
              id="tk-round-count"
              type="number"
              min={minRounds}
              value={roundsInput}
              disabled={!isAdmin || eventFinished}
              onChange={(e) => onRoundsInputChange(e.target.value)}
            />
            <span className="tk-hint">{roundsHint}</span>
          </div>
        )}
        {/* An event that never started has nothing worth archiving, so it's
            thrown away rather than filed under Past events as "cancelled". */}
        {isAdmin && !eventFinished && (
          <button
            className="tk-btn ghost tk-cancel-btn"
            onClick={isEmpty ? onDeleteEventClick : onCancelEventClick}
          >
            {isEmpty ? 'Delete event' : 'Cancel event'}
          </button>
        )}
      </div>
    </div>
  );
}
