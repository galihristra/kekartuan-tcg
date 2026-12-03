import { useCallback, useEffect, useRef, useState } from 'react';
import {
  listRegistrations,
  setRegistrationStatus,
  type Registration,
} from '../lib/eventStore';
import { getPokemon, pokemonSpriteUrl } from '../lib/pokemon';

interface PendingRegistrationsProps {
  eventId: string;
  /** Admits them onto the roster; resolves once both writes have landed. */
  onAdmit: (regs: Registration[]) => Promise<void>;
  /** Registration ids already on the roster, so a stale list can't offer them twice. */
  admittedIds: Set<string>;
}

/** How often the open queue re-checks for new sign-ups while the tab is visible. */
const POLL_INTERVAL_MS = 15_000;

/** The organizer's queue of participant self-registrations, awaiting admission.
 *  Polls while visible and re-checks when the tab regains focus: participants
 *  sign up from their own phones, so a load-once list silently goes stale and
 *  the organizer starts the event without ever seeing late sign-ups. */
export default function PendingRegistrations({
  eventId,
  onAdmit,
  admittedIds,
}: PendingRegistrationsProps) {
  const [regs, setRegs] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A background poll must not clobber the list mid-action (admit/dismiss),
  // and a slow response must not overwrite a newer one — otherwise a poll that
  // started before a dismiss could briefly bring the dismissed row back.
  const busyRef = useRef(false);
  const latestRequest = useRef(0);
  // Visible loads (first load, Refresh, after an action) in flight. A silent
  // poll that starts meanwhile would supersede their response and, if it then
  // failed, leave the panel saying "No new sign-ups" with no error.
  const visibleLoads = useRef(0);

  /** `silent` refreshes (polling, focus) skip the loading state and don't
   *  replace a visible error, so the panel doesn't flicker every 15s. */
  const refresh = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (silent && (busyRef.current || visibleLoads.current > 0)) return;
      if (!silent) {
        visibleLoads.current += 1;
        setLoading(true);
        setError(null);
      }
      const request = ++latestRequest.current;
      try {
        const next = await listRegistrations(eventId);
        if (request !== latestRequest.current) return;
        setRegs(next);
      } catch (e) {
        console.error('Failed to load registrations', e);
        if (request !== latestRequest.current) return;
        if (!silent) setError("Couldn't load registrations.");
      } finally {
        if (!silent) {
          visibleLoads.current -= 1;
          setLoading(false);
        }
      }
    },
    [eventId],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const poll = () => {
      if (document.visibilityState === 'visible')
        void refresh({ silent: true });
    };
    const id = window.setInterval(poll, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('focus', poll);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('focus', poll);
    };
  }, [refresh]);

  const run = async (action: () => Promise<void>) => {
    busyRef.current = true;
    // Drop any poll already in flight: it was sent before this action.
    latestRequest.current += 1;
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (e) {
      console.error('Registration action failed', e);
      setError("That didn't go through. Try again.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const admit = (targets: Registration[]) => run(() => onAdmit(targets));
  const dismiss = (reg: Registration) =>
    run(() => setRegistrationStatus([reg.id], 'rejected'));

  // Anything already on the roster (e.g. a status update that failed after the
  // roster write) shouldn't be offered for admission again.
  const pending = regs.filter((r) => !admittedIds.has(r.id));

  if (loading && regs.length === 0) {
    return <p className="tk-hint tk-pending-empty">Loading registrations…</p>;
  }

  if (pending.length === 0) {
    return (
      <div className="tk-pending">
        <div className="tk-pending-head">
          <h3>Pending · 0</h3>
          <button
            className="tk-btn ghost tk-btn--sm"
            disabled={busy}
            onClick={() => void refresh()}
          >
            Refresh
          </button>
        </div>
        {error ? (
          <p className="tk-error tk-hint">{error}</p>
        ) : (
          <p className="tk-hint">No new sign-ups.</p>
        )}
      </div>
    );
  }

  return (
    <div className="tk-pending">
      <div className="tk-pending-head">
        <h3>Pending · {pending.length}</h3>
        <button
          className="tk-btn ghost tk-btn--sm"
          disabled={busy}
          onClick={() => void refresh()}
        >
          Refresh
        </button>
      </div>

      {pending.map((r) => {
        const deck1 = getPokemon(r.deckPokemon1 ?? undefined);
        const deck2 = getPokemon(r.deckPokemon2 ?? undefined);
        return (
          <div className="tk-pending-row" key={r.id}>
            <div className="tk-pending-who">
              <span className="tk-pending-name" title={r.name}>
                {r.name}
              </span>
              {/* The sidebar is narrow, so both of these ellipsize — the title
                  attributes are how the organizer reads the full value. */}
              {r.email && (
                <span className="tk-hint" title={r.email}>
                  {r.email}
                </span>
              )}
            </div>
            <div className="tk-pending-decks">
              {deck1 && (
                <img
                  className="tk-deck-sprite-xs"
                  src={pokemonSpriteUrl(deck1)}
                  alt={deck1.name}
                  loading="lazy"
                />
              )}
              {deck2 && (
                <img
                  className="tk-deck-sprite-xs"
                  src={pokemonSpriteUrl(deck2)}
                  alt={deck2.name}
                  loading="lazy"
                />
              )}
            </div>
            <button
              className="tk-btn tk-btn--sm"
              disabled={busy}
              onClick={() => void admit([r])}
            >
              Admit
            </button>
            <button
              className="tk-x"
              disabled={busy}
              title={`Dismiss ${r.name}`}
              aria-label={`Dismiss ${r.name}`}
              onClick={() => void dismiss(r)}
            >
              ×
            </button>
          </div>
        );
      })}

      {pending.length > 1 && (
        <button
          className="tk-btn tk-pending-all"
          disabled={busy}
          onClick={() => void admit(pending)}
        >
          Admit all {pending.length}
        </button>
      )}
      {error && <p className="tk-error tk-hint">{error}</p>}
    </div>
  );
}
