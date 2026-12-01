/**
 * Google Identity Services (GIS): Google's own "Sign in with Google" button
 * and One Tap. Unlike the OAuth redirect, Google shows the site's origin
 * rather than the Supabase project's domain, and sign-in never leaves the
 * page. The ID token it hands back goes to `supabase.auth.signInWithIdToken`.
 *
 * Only the slice of the GIS API this app uses is typed here.
 */

export const GSI_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface GsiCredentialResponse {
  /** The Google ID token (a JWT). */
  credential: string;
}

export interface GsiInitializeOptions {
  client_id: string;
  callback: (response: GsiCredentialResponse) => void;
  /** Google puts this in the ID token's `nonce` claim. */
  nonce?: string;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
  context?: 'signin' | 'signup' | 'use';
  itp_support?: boolean;
  use_fedcm_for_prompt?: boolean;
  use_fedcm_for_button?: boolean;
}

export interface GsiButtonOptions {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  /** Pixels, 200–400. */
  width?: number;
}

export interface GsiId {
  initialize(options: GsiInitializeOptions): void;
  renderButton(parent: HTMLElement, options: GsiButtonOptions): void;
  prompt(): void;
  cancel(): void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GsiId } };
  }
}

/** The OAuth web client ID, or null when it isn't configured. Public, not a
 *  secret: it ends up in every page Google renders the button on. */
export function googleClientId(): string | null {
  const id = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  return id ? id : null;
}

let loading: Promise<GsiId> | null = null;

/** Injects the GIS script once and resolves with `google.accounts.id`.
 *  A failed load clears the cache so the next dialog open can retry. */
export function loadGoogleIdentity(timeoutMs = 10_000): Promise<GsiId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  if (loading) return loading;

  loading = new Promise<GsiId>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GSI_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    const timer = window.setTimeout(
      () => fail(new Error('Google sign-in took too long to load')),
      timeoutMs,
    );
    function fail(err: Error) {
      window.clearTimeout(timer);
      script.remove();
      loading = null;
      reject(err);
    }
    script.onload = () => {
      const id = window.google?.accounts?.id;
      if (id) {
        window.clearTimeout(timer);
        resolve(id);
      } else {
        fail(new Error('Google sign-in loaded without its API'));
      }
    };
    script.onerror = () => fail(new Error('Google sign-in failed to load'));
    document.head.appendChild(script);
  });
  return loading;
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

/** SHA-256 of `value` as lowercase hex — the form Supabase compares the ID
 *  token's `nonce` claim against. */
export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  return toHex(await crypto.subtle.digest('SHA-256', data));
}

/** A fresh nonce pair: `hashed` goes to Google's `initialize`, `raw` to
 *  `signInWithIdToken`, which hashes it again and checks they match. That
 *  ties the token to this page load, so a token captured elsewhere can't be
 *  replayed here. */
export async function createNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const raw = toHex(bytes.buffer);
  return { raw, hashed: await sha256Hex(raw) };
}
