import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createEvent, defaultEventName } from '../lib/eventStore';
import type { MatchFormat, Mode } from '../lib/eventStore';
import { MODE_LABELS } from './FormatBadge';
import { LeaderboardToggle } from './LeaderboardSetting';
import Modal from './Modal';

const MODE_OPTIONS: Mode[] = ['swiss', 'league', 'single', 'double'];
// Spelled out here: the short "Bo1" reads oddly once the control uppercases it.
const MATCH_FORMAT_OPTIONS: [MatchFormat, string][] = [
  ['bo1', 'Best of 1'],
  ['bo3', 'Best of 3'],
];

interface CreateEventModalProps {
  open: boolean;
  onClose: () => void;
}

/** The organizer's form for starting a new event. Opening the popup and
 *  pressing "Create event" is deliberate enough, so there's no second
 *  confirmation; the new event opens straight away. */
export default function CreateEventModal({
  open,
  onClose,
}: CreateEventModalProps) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<Mode>('swiss');
  // Most of the store's Swiss events are played Best of 1.
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('bo1');
  const [inLeaderboard, setInLeaderboard] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleCreate = async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const rec = await createEvent({
        name,
        mode,
        matchFormat,
        countsTowardLeaderboard: inLeaderboard,
      });
      navigate(`/event/${rec.slug}`);
    } catch (e) {
      console.error('Failed to start event', e);
      setError("Couldn't create the event. Try again.");
      setCreating(false);
    }
  };

  const handleClose = () => {
    // Mid-request the event may already exist; let it finish and navigate.
    if (creating) return;
    setError(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Create New Event"
      className="tk-modal--wide"
    >
      <form
        className="tk-new-event"
        onSubmit={(e) => {
          e.preventDefault();
          void handleCreate();
        }}
      >
        <div className="tk-reg-field">
          <label htmlFor="tk-new-event-name">
            Event name <span className="tk-hint">(optional)</span>
          </label>
          <input
            id="tk-new-event-name"
            className="tk-modal-input"
            value={name}
            placeholder={defaultEventName()}
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="tk-reg-field">
          <label htmlFor="tk-new-event-format">Format</label>
          <span className="tk-modal-select">
            <select
              id="tk-new-event-format"
              className="tk-modal-input"
              value={mode}
              onChange={(e) => setMode(e.target.value as Mode)}
            >
              {MODE_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </span>
        </div>

        {/* League is always Best of 3 and brackets don't use it, so only
            Swiss asks. */}
        {mode === 'swiss' && (
          <div className="tk-reg-field">
            <label id="tk-new-event-match">Match</label>
            <div
              className="tk-segmented tk-segmented--block"
              role="group"
              aria-labelledby="tk-new-event-match"
            >
              {MATCH_FORMAT_OPTIONS.map(([f, label]) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={matchFormat === f}
                  onClick={() => setMatchFormat(f)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <LeaderboardToggle
          checked={inLeaderboard}
          onChange={setInLeaderboard}
        />
        <p className="tk-hint tk-new-event-hint">
          The format is fixed once players are added. The leaderboard setting
          can be changed until the event finishes.
        </p>

        {error && <p className="tk-error tk-reg-error">{error}</p>}

        <div className="tk-modal-actions">
          <button
            type="button"
            className="tk-btn ghost"
            disabled={creating}
            onClick={handleClose}
          >
            Cancel
          </button>
          <button type="submit" className="tk-btn" disabled={creating}>
            {creating ? 'Creating…' : 'Create event'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
