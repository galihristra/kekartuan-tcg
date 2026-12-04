import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listActiveEvents, matchFormatOf } from '../lib/eventStore';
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
}

/** The organizer's list of everything currently running, and where new events
 *  are started. Several events can be active at once. */
export default function EventsDashboardPage({
  isAdmin,
}: EventsDashboardPageProps) {
  const [active, setActive] = useState<ArchivedEventSummary[]>([]);
  const [creatingEvent, setCreatingEvent] = useState(false);

  useEffect(() => {
    // Participants reach their event by link, so there's nothing to list for
    // them — and no reason to expose every running event to anyone who visits.
    if (!isAdmin) return;
    listActiveEvents()
      .then(setActive)
      .catch((e) => console.error('Failed to list active events', e));
  }, [isAdmin]);

  if (!isAdmin) {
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
