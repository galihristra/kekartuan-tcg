import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  hasEventInProgress,
  listActiveEvents,
  matchFormatOf,
} from '../lib/eventStore';
import { MATCH_FORMAT_LABELS, MODE_LABELS } from '../components/FormatBadge';
import CreateEventModal from '../components/CreateEventModal';
import type {
  ArchivedEventSummary,
  MatchFormat,
  Mode,
} from '../lib/eventStore';

/** "Swiss Bo1", "League", … — Swiss is the only format with a match length. */
function formatLabel(mode: Mode, matchFormat: MatchFormat): string {
  if (mode !== 'swiss') return MODE_LABELS[mode];
  return `${MODE_LABELS[mode]} ${MATCH_FORMAT_LABELS[matchFormat]}`;
}

function progressLabel(ev: ArchivedEventSummary): string {
  const { mode, round, eventFinished } = ev.state;
  const format = formatLabel(mode, matchFormatOf(ev.state));
  if (eventFinished) return `${format} · finished`;
  if (round === 0) return `${format} · not started`;
  if (mode === 'single' || mode === 'double')
    return `${format} · bracket in progress`;
  return `${format} · round ${round}`;
}

interface EventsDashboardPageProps {
  isAdmin: boolean;
  /** False until sign-in and role are settled; before that `isAdmin` reads
   *  false even for an organizer. */
  authReady: boolean;
}

/** The organizer's list of everything currently running, and where new events
 *  are started. Several events can be active at once. Visitors are sent to
 *  the past events when nothing is being held. */
export default function EventsDashboardPage({
  isAdmin,
  authReady,
}: EventsDashboardPageProps) {
  const [active, setActive] = useState<ArchivedEventSummary[]>([]);
  const [creatingEvent, setCreatingEvent] = useState(false);
  // null until known. Checked on mount, alongside sign-in, so a visitor
  // isn't kept waiting on one and then the other.
  const [eventInProgress, setEventInProgress] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    hasEventInProgress()
      .then((inProgress) => {
        if (!cancelled) setEventInProgress(inProgress);
      })
      .catch((e) => {
        console.error('Failed to check for a running event', e);
        // Unknown: keep the visitor here rather than guess.
        if (!cancelled) setEventInProgress(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // Participants reach their event by link, so there's nothing to list for
    // them — and no reason to expose every running event to anyone who visits.
    if (!isAdmin) return;
    listActiveEvents()
      .then(setActive)
      .catch((e) => console.error('Failed to list active events', e));
  }, [isAdmin]);

  if (!isAdmin) {
    // Waiting avoids flashing the message below at an organizer whose role
    // hasn't loaded yet, or at a visitor who's about to be redirected.
    if (!authReady || eventInProgress === null) {
      return (
        <div className="tk-panel">
          <div className="tk-loading">Loading…</div>
        </div>
      );
    }
    // `replace`, so Back from the past events doesn't bounce off this page.
    if (!eventInProgress) return <Navigate to="/past-events" replace />;
    return (
      <div className="tk-panel">
        <div className="tk-empty tk-empty--spaced">
          Ask the organizer for your event's link.
          <br />
          <Link className="tk-btn ghost tk-reseed" to="/past-events">
            Browse past events
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="tk-panel">
      <div className="tk-roundbar">
        <div className="tk-roundlabel">Events</div>
        <div className="tk-roundbar-actions">
          <Link className="tk-btn ghost" to="/past-events">
            Past events
          </Link>
          <button className="tk-btn" onClick={() => setCreatingEvent(true)}>
            Create New Event
          </button>
        </div>
      </div>

      {active.length === 0 ? (
        <div className="tk-empty tk-empty--spaced">
          No events running right now.
        </div>
      ) : (
        <div className="tk-archive-list">
          {active.map((ev) => (
            <Link
              className="tk-archive-item"
              key={ev.id}
              to={`/event/${ev.slug}`}
            >
              <div className="tk-archive-name">{ev.name}</div>
              <div className="tk-archive-meta">
                {ev.state.players.length} players · {progressLabel(ev)}
                {ev.location ? ` · ${ev.location}` : ''}
              </div>
            </Link>
          ))}
        </div>
      )}

      <CreateEventModal
        open={creatingEvent}
        onClose={() => setCreatingEvent(false)}
      />
    </div>
  );
}
