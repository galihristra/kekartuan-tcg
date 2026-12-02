/**
 * Local record of "this browser already registered for event X".
 *
 * Participants have no account and no read access to the registrations table
 * (it holds everyone's email), so their own sign-up state can't be fetched back
 * from the server. This flag is what stops the common accidental double-submit
 * on refresh; it's a convenience, not a guarantee — clearing site data or
 * switching devices loses it, and the real duplicate defences are the unique
 * email index and the organizer reviewing the pending list.
 */

const KEY_PREFIX = 'tk-registered:';

function key(eventId: string): string {
  return `${KEY_PREFIX}${eventId}`;
}

export function hasRegisteredLocally(eventId: string): boolean {
  try {
    return localStorage.getItem(key(eventId)) !== null;
  } catch {
    // Storage can be unavailable (private mode, blocked cookies). Losing the
    // flag just means we offer to register again.
    return false;
  }
}

export function markRegisteredLocally(eventId: string, name: string): void {
  try {
    localStorage.setItem(key(eventId), name);
  } catch {
    // Non-fatal: the registration itself already landed server-side.
  }
}

/** The name this browser registered under, for the "you're registered" note. */
export function registeredName(eventId: string): string | null {
  try {
    return localStorage.getItem(key(eventId));
  } catch {
    return null;
  }
}

/**
 * Query param that opens the sign-up form straight away, so organizers can
 * share a one-tap link like `/event/<slug>?register=true`.
 */
export const REGISTER_PARAM = 'register';

/** `?register`, `?register=true`, `?register=1` open the form; `false`/`0` don't. */
export function isRegisterRequested(value: string | null): boolean {
  if (value === null) return false;
  const v = value.trim().toLowerCase();
  return v !== 'false' && v !== '0' && v !== 'no';
}

/**
 * Whether a `?register` link should pop the form. Checked in this order: who's
 * viewing and whether they've already signed up come first, so a participant
 * re-opening the shared link sees "you're registered" instead of a fresh form.
 */
export function shouldAutoOpenRegistration({
  requested,
  isAdmin,
  alreadyRegistered,
  registrationOpen,
}: {
  requested: boolean;
  isAdmin: boolean;
  alreadyRegistered: boolean;
  registrationOpen: boolean;
}): boolean {
  if (isAdmin || alreadyRegistered) return false;
  return requested && registrationOpen;
}
