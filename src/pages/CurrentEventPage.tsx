import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { EventStateApi } from '../hooks/useEventState';
import {
  REGISTER_PARAM,
  hasRegisteredLocally,
  isRegisterRequested,
  registeredName,
  shouldAutoOpenRegistration,
} from '../lib/selfRegistration';
import EventSidebar from '../components/EventSidebar';
import SwissPanel from '../components/SwissPanel';
import LeaguePanel from '../components/LeaguePanel';
import SingleElimPanel from '../components/SingleElimPanel';
import DoubleElimPanel from '../components/DoubleElimPanel';
import DeckEditModal from '../components/DeckEditModal';
import RegistrationModal from '../components/RegistrationModal';
import ConfirmModal from '../components/ConfirmModal';
import { confirmationCopy, type EventAction } from '../lib/eventConfirmations';
import { DecksHiddenProvider, decksHidden } from '../lib/deckVisibility';

interface CurrentEventPageProps {
  ev: EventStateApi;
  isAdmin: boolean;
}

/** The live event: roster, pairings/brackets, and the event lifecycle actions. */
export default function CurrentEventPage({
  ev,
  isAdmin,
}: CurrentEventPageProps) {
  // The event step waiting on the organizer's confirmation, if any.
  const [confirming, setConfirming] = useState<EventAction | null>(null);
  const [showRegister, setShowRegister] = useState(false);
  // Which event this session just registered for. Tracked as an id rather than a
  // boolean so it doesn't carry over when the active event is replaced — a plain
  // flag would tell someone they're registered for an event they've never seen.
  const [registeredFor, setRegisteredFor] = useState<string | null>(null);
  const [editingDeckPlayerId, setEditingDeckPlayerId] = useState<string | null>(
    null,
  );
  const editingDeckPlayer = editingDeckPlayerId
    ? (ev.playerMap[editingDeckPlayerId] ?? null)
    : null;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const registerParam = searchParams.get(REGISTER_PARAM);
  // The confirm dialog only renders past the loading/error guards below. A
  // reload landing while it's up (the event refetches on its own) swaps it for
  // the loading panel, so the lock is tied to what actually renders — keyed off
  // `confirming` alone it would strand the page unscrollable with no dialog
  // left to dismiss.
  const confirmOpen = confirming !== null && !ev.loading && !ev.loadError;

  // ...and don't pop the dialog back up once that reload finishes.
  useEffect(() => {
    if (ev.loading || ev.loadError) setConfirming(null);
  }, [ev.loading, ev.loadError]);

  /** Follow the event to its new URL, so the address bar and any copy-link
   *  action reflect the slug that was just claimed. */
  const handleSlugChange = async (slug: string) => {
    const saved = await ev.updateSlug(slug);
    navigate(`/event/${saved}`, { replace: true });
    return saved;
  };

  const leaveForDashboard = async (action: 'delete' | 'archive') => {
    if (action === 'delete') await ev.deleteThisEvent();
    else await ev.archiveThisEvent();
    setConfirming(null);
    navigate('/');
  };

  const generateBracket = () => {
    if (ev.mode === 'single') ev.genSingle();
    else if (ev.mode === 'double') ev.genDouble();
  };

  /** Runs the step the organizer just confirmed. */
  const runConfirmed = () => {
    switch (confirming) {
      case 'startRound':
        ev.startRound();
        break;
      case 'generateBracket':
        generateBracket();
        break;
      case 'finishEvent':
        ev.finishEvent();
        break;
      case 'closeEvent':
      case 'cancelEvent':
        void leaveForDashboard('archive');
        return;
      case 'deleteEvent':
        void leaveForDashboard('delete');
        return;
    }
    setConfirming(null);
  };

  const confirmation =
    confirming === null
      ? null
      : confirmationCopy(confirming, {
          mode: ev.mode,
          round: ev.round,
          eventName: ev.eventName,
          // Generating a bracket starts round 1.
          hasBracket: ev.round > 0,
        });

  const alreadyRegistered =
    registeredFor === ev.eventId || hasRegisteredLocally(ev.eventId);

  // One-tap sign-up links (`?register=true`). Waits for the event to load so
  // the already-registered check and registration status are real, then drops
  // the param so a refresh or a closed form doesn't keep re-opening it.
  useEffect(() => {
    if (registerParam === null || ev.loading || ev.loadError) return;
    if (
      shouldAutoOpenRegistration({
        requested: isRegisterRequested(registerParam),
        isAdmin,
        alreadyRegistered,
        registrationOpen: ev.registrationOpen,
      })
    ) {
      setShowRegister(true);
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(REGISTER_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [
    registerParam,
    ev.loading,
    ev.loadError,
    ev.registrationOpen,
    isAdmin,
    alreadyRegistered,
    setSearchParams,
  ]);

  // An event is "active" once it's running but not yet finished. On mobile this
  // flips the layout to lead with pairings/standings and collapses the roster.
  const eventStarted = (() => {
    switch (ev.mode) {
      case 'swiss':
        return ev.round > 0;
      case 'single':
        return ev.singleBracket != null;
      case 'double':
        return ev.doubleBracket != null;
      case 'league':
        return ev.round > 0;
    }
  })();
  const eventActive = !ev.eventFinished && eventStarted;
  const hideDecks = decksHidden({
    canEdit: isAdmin,
    eventFinished: ev.eventFinished,
  });

  if (ev.loading) return <div className="tk-loading">Loading event…</div>;

  if (ev.loadError) {
    return (
      <div className="tk-empty">
        Couldn't connect to the database: {ev.loadError}
        <br />
        Check the values in <b>.env.local</b> and that the <b>events</b> table
        exists (run <b>supabase/schema.sql</b>).
      </div>
    );
  }

  return (
    <DecksHiddenProvider value={hideDecks}>
      {!isAdmin && ev.registrationOpen && (
        <div className="tk-join">
          {alreadyRegistered ? (
            <>
              <span className="tk-join-ok">
                You're registered
                {registeredName(ev.eventId)
                  ? ` as ${registeredName(ev.eventId)}`
                  : ''}{' '}
                ✓
              </span>
              <span className="tk-hint">
                The organizer will confirm you — talk to them at the event to
                change your deck.
              </span>
            </>
          ) : (
            <>
              <div className="tk-join-copy">
                <strong>Registration is open</strong>
                <span className="tk-hint">
                  Sign up for {ev.eventName} — no account needed.
                </span>
              </div>
              <button className="tk-btn" onClick={() => setShowRegister(true)}>
                Join event
              </button>
            </>
          )}
        </div>
      )}

      <div className={`tk-layout ${eventActive ? 'tk-layout--active' : ''}`}>
        <EventSidebar
          isAdmin={isAdmin}
          eventId={ev.eventId}
          eventSlug={ev.eventSlug}
          onSlugChange={handleSlugChange}
          registrationOpen={ev.registrationOpen}
          onAdmitRegistrations={ev.admitRegistrations}
          eventActive={eventActive}
          eventName={ev.eventName}
          onEventNameChange={ev.setEventName}
          eventLocation={ev.eventLocation}
          onEventLocationChange={ev.setEventLocation}
          eventDescription={ev.eventDescription}
          onEventDescriptionChange={ev.setEventDescription}
          saveLabel={ev.saveLabel}
          players={ev.players}
          onRenamePlayer={ev.renamePlayer}
          onRemovePlayer={ev.removePlayer}
          onDropPlayer={ev.dropPlayer}
          onAddPlayer={ev.addPlayer}
          onEditDeck={setEditingDeckPlayerId}
          rosterLocked={ev.rosterLocked}
          lateEntryOpen={ev.lateEntryOpen}
          canAddPlayers={ev.canAddPlayers}
          removablePlayerIds={ev.removablePlayerIds}
          mode={ev.mode}
          modeLocked={ev.modeLocked}
          onModeChange={ev.setMode}
          matchFormat={ev.matchFormat}
          matchFormatLocked={ev.matchFormatLocked}
          onMatchFormatChange={ev.setMatchFormat}
          inLeaderboard={ev.inLeaderboard}
          onInLeaderboardChange={ev.setInLeaderboard}
          roundsInput={ev.roundsInput}
          onRoundsInputChange={ev.setRoundsInput}
          roundsValid={ev.roundsValid}
          minRounds={ev.minRounds}
          recommendedRounds={ev.recommendedRounds}
          round={ev.round}
          eventFinished={ev.eventFinished}
          isEmpty={ev.isEmpty}
          onCancelEventClick={() => setConfirming('cancelEvent')}
          onDeleteEventClick={() => setConfirming('deleteEvent')}
        />

        <div>
          {ev.mode === 'swiss' && (
            <SwissPanel
              isAdmin={isAdmin}
              eventFinished={ev.eventFinished}
              round={ev.round}
              roundCount={ev.roundCount}
              roundComplete={ev.roundComplete}
              matches={ev.matches}
              playerMap={ev.playerMap}
              standings={ev.standings}
              playersCount={ev.players.length}
              roundsValid={ev.roundsValid}
              eventName={ev.eventName}
              eventDate={ev.eventCreatedAt}
              matchFormat={ev.matchFormat}
              standingsMode={ev.standingsMode}
              onStartRound={() => setConfirming('startRound')}
              onFinishEvent={() => setConfirming('finishEvent')}
              onNewEvent={() => setConfirming('closeEvent')}
              onReportSwiss={ev.reportSwiss}
              onSwapPlayers={ev.swapSwissPlayers}
            />
          )}

          {ev.mode === 'league' && (
            <LeaguePanel
              isAdmin={isAdmin}
              eventFinished={ev.eventFinished}
              round={ev.round}
              roundCount={ev.roundCount}
              roundComplete={ev.roundComplete}
              matches={ev.matches}
              playerMap={ev.playerMap}
              standings={ev.standings}
              playersCount={ev.players.length}
              eventName={ev.eventName}
              eventDate={ev.eventCreatedAt}
              onStartRound={() => setConfirming('startRound')}
              onFinishEvent={() => setConfirming('finishEvent')}
              onNewEvent={() => setConfirming('closeEvent')}
              onReportGame={ev.reportLeagueGame}
              onDraw={ev.reportLeagueDraw}
              onDoubleLoss={ev.reportLeagueDoubleLoss}
              onEditMatch={(m) =>
                ev.reportSwiss(m, { result: null, p1Games: 0, p2Games: 0 })
              }
              onReorderTied={ev.reorderTiedPlayer}
              onClearTieOrder={ev.clearStandingsOrder}
              hasTieOrder={ev.standingsOrder.length > 0}
            />
          )}

          {ev.mode === 'single' && (
            <SingleElimPanel
              isAdmin={isAdmin}
              playersCount={ev.players.length}
              playerMap={ev.playerMap}
              bracket={ev.singleBracket}
              eventFinished={ev.eventFinished}
              onGenerate={() => setConfirming('generateBracket')}
              onReport={ev.reportSingle}
              onUndo={ev.undoSingle}
              onFinishEvent={() => setConfirming('finishEvent')}
              onNewEvent={() => setConfirming('closeEvent')}
            />
          )}

          {ev.mode === 'double' && (
            <DoubleElimPanel
              isAdmin={isAdmin}
              playersCount={ev.players.length}
              playerMap={ev.playerMap}
              bracket={ev.doubleBracket}
              eventFinished={ev.eventFinished}
              onGenerate={() => setConfirming('generateBracket')}
              onReport={ev.reportDouble}
              onFinishEvent={() => setConfirming('finishEvent')}
              onNewEvent={() => setConfirming('closeEvent')}
            />
          )}
        </div>
      </div>

      {confirmation && (
        <ConfirmModal
          open={confirmOpen}
          onClose={() => setConfirming(null)}
          onConfirm={runConfirmed}
          title={confirmation.title}
          confirmLabel={confirmation.confirmLabel}
          cancelLabel={confirmation.cancelLabel}
          danger={confirmation.danger}
        >
          {confirmation.body}
        </ConfirmModal>
      )}

      {/* Organizer sign-in resolves after the page loads, so a link-opened form
          can be up before we know they're an organizer — hide it once we do. */}
      {showRegister && !isAdmin && ev.registrationOpen && (
        <RegistrationModal
          // Drop any half-filled form (or a previous confirmation) if the active
          // event is replaced while the modal is open.
          key={ev.eventId}
          open
          onClose={() => setShowRegister(false)}
          eventId={ev.eventId}
          eventName={ev.eventName}
          onRegistered={() => setRegisteredFor(ev.eventId)}
        />
      )}

      {editingDeckPlayer && (
        <DeckEditModal
          key={editingDeckPlayer.id}
          open
          onClose={() => setEditingDeckPlayerId(null)}
          eventName={ev.eventName}
          player={editingDeckPlayer}
          eventInLeaderboard={ev.inLeaderboard}
          leaderboardLocked={ev.eventFinished}
          onSave={(edit) => {
            ev.updatePlayerEntry(editingDeckPlayer.id, edit);
            setEditingDeckPlayerId(null);
          }}
        />
      )}
    </DecksHiddenProvider>
  );
}
