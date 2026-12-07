import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  getMyRole,
  getSession,
  onAuthStateChange,
  type AppRole,
} from '../lib/auth';

export function useAdminSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);
  // Until both are known, `canEdit` reads false even for an organizer, so
  // anything that acts on "not staff" (like sending visitors elsewhere) waits.
  const [sessionChecked, setSessionChecked] = useState(false);
  const [roleCheckedFor, setRoleCheckedFor] = useState<string | null>(null);

  useEffect(() => {
    getSession()
      .then(setSession)
      .catch((e) => console.error('Failed to get session', e))
      .finally(() => setSessionChecked(true));
    return onAuthStateChange(setSession);
  }, []);

  // Keyed on the user, not the session object: the hourly token refresh hands
  // back a new session for the same person and shouldn't refetch. Fetched here
  // rather than inside the auth listener, where awaiting another Supabase call
  // can deadlock the client.
  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!userId) {
      setRole(null);
      setRoleLoading(false);
      return;
    }
    let cancelled = false;
    setRoleLoading(true);
    getMyRole()
      .then((r) => {
        if (!cancelled) setRole(r);
      })
      .catch((e) => {
        console.error('Failed to load role', e);
        if (!cancelled) setRole(null);
      })
      .finally(() => {
        if (cancelled) return;
        setRoleLoading(false);
        setRoleCheckedFor(userId);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const authReady =
    sessionChecked && (userId === null || roleCheckedFor === userId);

  return {
    session,
    role,
    roleLoading,
    /** Sign-in and role are both settled, so `canEdit` can be trusted. */
    authReady,
    /** May manage who has access. */
    isAdmin: role === 'admin',
    /** May create and run events — admins and organizers alike. */
    canEdit: role === 'admin' || role === 'organizer',
  };
}
