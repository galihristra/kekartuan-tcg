import { useEffect, useRef, useState } from 'react';
import type { Theme } from '../hooks/useTheme';
import {
  createNonce,
  googleClientId,
  loadGoogleIdentity,
  type GsiId,
} from '../lib/googleIdentity';

interface GoogleSignInButtonProps {
  theme: Theme;
  /** Gets Google's ID token and the raw nonce whose hash Google signed. */
  onCredential: (token: string, rawNonce: string) => void;
  /** The full-page OAuth redirect, used when GIS isn't available. */
  onRedirectFallback: () => void;
  busy: boolean;
  busyLabel: string;
}

type Phase = 'loading' | 'ready' | 'unavailable';

/** Google's own button widths run 200–400px. */
const MIN_WIDTH = 200;
const MAX_WIDTH = 400;

/**
 * Google's rendered "Sign in with Google" button, plus One Tap, both via
 * Google Identity Services. The GIS script loads on mount, so only once the
 * sign-in dialog opens. Without `VITE_GOOGLE_CLIENT_ID`, or if the script
 * fails to load (blocked, offline), it falls back to a plain button that runs
 * the OAuth redirect instead, so sign-in keeps working.
 */
export default function GoogleSignInButton({
  theme,
  onCredential,
  onRedirectFallback,
  busy,
  busyLabel,
}: GoogleSignInButtonProps) {
  const clientId = googleClientId();
  const [phase, setPhase] = useState<Phase>(
    clientId ? 'loading' : 'unavailable',
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const gsiRef = useRef<GsiId | null>(null);
  const nonceRef = useRef<string | null>(null);
  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;

  // Load, then initialize with a nonce minted for this dialog, then offer
  // One Tap. Every open gets a fresh nonce; GIS keeps the last initialize.
  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    (async () => {
      try {
        const [gsi, nonce] = await Promise.all([
          loadGoogleIdentity(),
          createNonce(),
        ]);
        if (cancelled) return;
        nonceRef.current = nonce.raw;
        gsi.initialize({
          client_id: clientId,
          nonce: nonce.hashed,
          callback: (response) => {
            const raw = nonceRef.current;
            if (raw) onCredentialRef.current(response.credential, raw);
          },
          context: 'signin',
          auto_select: false,
          cancel_on_tap_outside: true,
          itp_support: true,
          use_fedcm_for_prompt: true,
        });
        gsiRef.current = gsi;
        setPhase('ready');
        gsi.prompt();
      } catch (e) {
        console.warn('Google Identity Services unavailable', e);
        if (!cancelled) setPhase('unavailable');
      }
    })();
    return () => {
      cancelled = true;
      // Closing the dialog shouldn't leave One Tap floating over the page.
      gsiRef.current?.cancel();
      gsiRef.current = null;
    };
  }, [clientId]);

  // (Re)draw Google's button, matching the app's theme.
  useEffect(() => {
    const gsi = gsiRef.current;
    const el = containerRef.current;
    if (phase !== 'ready' || !gsi || !el) return;
    const width = Math.round(
      Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, el.clientWidth)),
    );
    el.replaceChildren();
    gsi.renderButton(el, {
      type: 'standard',
      theme: theme === 'dark' ? 'filled_black' : 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      logo_alignment: 'center',
      width,
    });
  }, [phase, theme]);

  if (phase === 'unavailable') {
    return (
      <button
        type="button"
        className="tk-btn tk-btn--block"
        onClick={onRedirectFallback}
        disabled={busy}
      >
        {busy ? busyLabel : 'Continue with Google'}
      </button>
    );
  }

  return (
    <div className="tk-gsi">
      <div
        ref={containerRef}
        className="tk-gsi-button"
        aria-busy={phase === 'loading'}
      />
      {phase === 'loading' && (
        <div className="tk-gsi-placeholder tk-hint">
          Loading Google sign-in…
        </div>
      )}
      {busy && <div className="tk-gsi-placeholder tk-hint">{busyLabel}</div>}
    </div>
  );
}
